import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import {
  adminInvites,
  adminMembers,
  adminSessions,
  adminSetup,
  adminSignInCodes,
  conventions,
  organizations,
  orgInviteSends,
  orgInvites,
  orgMembers,
} from "../db/schema";
import {
  addConvention,
  addMember,
  addOrg,
  addOrgMember,
  allowMemberRole,
  createTestCatalog,
  type TestCatalog,
} from "./d1-sqlite";

describe("the catalog migrations", () => {
  it("create the sign-in tables with the columns the Drizzle schema declares", () => {
    const catalog = createTestCatalog();
    for (const table of [
      adminInvites,
      adminMembers,
      adminSignInCodes,
      adminSessions,
      adminSetup,
      conventions,
      organizations,
      orgMembers,
      orgInvites,
      orgInviteSends,
    ]) {
      const config = getTableConfig(table);
      const columns = catalog
        .rows<{ name: string }>(`PRAGMA table_info(${config.name})`)
        .map((column) => column.name)
        .sort();
      expect(columns, config.name).toEqual(
        config.columns.map((column) => column.name).sort(),
      );
      const indexes = catalog
        .rows<{ name: string }>(`PRAGMA index_list(${config.name})`)
        .map((index) => index.name);
      for (const index of config.indexes) {
        expect(indexes, config.name).toContain(index.config.name);
      }
    }
  });

  it("drops a member's sessions when the member is deleted", () => {
    const catalog = createTestCatalog();
    addMember(catalog, "a@example.com");
    catalog.exec(
      "INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES ('h', 'a@example.com', 0, 1, 0)",
    );
    catalog.exec("DELETE FROM admin_members WHERE email = 'a@example.com'");
    expect(catalog.rows("SELECT * FROM admin_sessions")).toEqual([]);
  });

  it("refuses a session for an address that is not a member", () => {
    const catalog = createTestCatalog();
    expect(() =>
      catalog.exec(
        "INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES ('h', 'nobody@example.com', 0, 1, 0)",
      ),
    ).toThrow(/FOREIGN KEY/);
  });

  it("can stand in for 0010's member role without losing columns, sessions or setup", () => {
    const columns = (catalog: TestCatalog) =>
      catalog.rows("PRAGMA table_info(admin_members)");
    const session = (email: string) =>
      `INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES ('${email}', '${email}', 0, 1, 0)`;

    const catalog = createTestCatalog();
    const before = columns(catalog);
    addMember(catalog, "owner@example.com", "owner");
    catalog.exec(session("owner@example.com"));
    expect(() => addMember(catalog, "partner@example.com", "member")).toThrow(
      /CHECK/,
    );

    allowMemberRole(catalog);
    allowMemberRole(catalog);
    expect(columns(catalog)).toEqual(before);
    addMember(catalog, "partner@example.com", "member");
    expect(() =>
      addMember(catalog, "other@example.com", "admin" as "member"),
    ).toThrow(/CHECK/);
    expect(catalog.rows("SELECT email FROM admin_sessions")).toEqual([
      { email: "owner@example.com" },
    ]);
    expect(catalog.rows("PRAGMA foreign_key_check")).toEqual([]);
    expect(() => catalog.exec(session("nobody@example.com"))).toThrow(
      /FOREIGN KEY/,
    );
    catalog.exec("DELETE FROM admin_members WHERE email = 'owner@example.com'");
    expect(catalog.rows("SELECT * FROM admin_sessions")).toEqual([]);

    const fresh = createTestCatalog();
    allowMemberRole(fresh);
    addMember(fresh, "partner@example.com", "member");
    expect(fresh.rows("SELECT id FROM admin_setup")).toEqual([{ id: 1 }]);
  });
});

it("binds numbered D1 placeholders by index, including reused parameters", async () => {
  const { database, sqlite } = createTestCatalog();

  try {
    const row = await database
      .prepare("SELECT ?1 AS first, ?3 AS third, ?1 AS first_again")
      .bind("first", "unused", "third")
      .first<{ first: string; third: string; first_again: string }>();

    expect(row).toEqual({
      first: "first",
      third: "third",
      first_again: "first",
    });
  } finally {
    sqlite.close();
  }
});

it("closes setup when migrating an existing disabled membership", () => {
  const catalog = createTestCatalog();
  catalog.sqlite.exec(
    "DROP TRIGGER admin_member_completes_setup; DROP TABLE admin_setup;",
  );
  addMember(catalog, "old@example.com", "owner", "disabled");
  catalog.sqlite.exec(
    readFileSync(
      new URL(
        "../../drizzle/migrations/0005_first_owner_setup.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  expect(catalog.rows("SELECT id FROM admin_setup")).toEqual([{ id: 1 }]);
  catalog.exec("DELETE FROM admin_members");
  expect(catalog.rows("SELECT id FROM admin_setup")).toEqual([{ id: 1 }]);
});

it("backfills only currently published revisions and restores immutability", () => {
  const catalog = createTestCatalog("0007");
  try {
    for (const [id, revision, snapshotJson] of [
      [
        "valid",
        1,
        JSON.stringify({
          id: "valid",
          slug: "valid-con",
          name: "Valid",
          startsOn: "2030-01-01",
          sessions: [{ id: "one" }],
        }),
      ],
      ["old", 1, JSON.stringify({ id: "old", slug: "old-con", sessions: [] })],
      ["invalid", 1, "{"],
      [
        "no-sessions",
        1,
        JSON.stringify({ id: "no-sessions", slug: "no-sessions" }),
      ],
    ] as const) {
      catalog.exec(
        `INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
        VALUES (?, ?, 'Demo', 'City', 'US', '2030-01-01', '2030-01-02', 'UTC', 'https://example.test', 'published', ?, 1, 'fixture', 'fixture', 0, 0)`,
        id,
        `${id}-con`,
        `${id}-con`,
      );
      catalog.exec(
        `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES (?, ?, ?, ?, 'Fixture', 'fixture')`,
        `${id}-${revision}`,
        id,
        revision,
        snapshotJson,
      );
    }
    catalog.exec(
      `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES ('valid-0', 'valid', 0, '{}', 'Old', 'fixture')`,
    );
    const migration = readFileSync(
      new URL(
        "../../drizzle/migrations/0008_revision_index.sql",
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of migration.split("--> statement-breakpoint"))
      catalog.sqlite.exec(statement);
    const rows = catalog.rows<{ id: string; index_json: string | null }>(
      "SELECT id, index_json FROM convention_revisions ORDER BY id",
    );
    expect(
      JSON.parse(rows.find((row) => row.id === "valid-1")?.index_json ?? "{}"),
    ).toMatchObject({ slug: "valid-con", sessionCount: 1 });
    expect(rows.find((row) => row.id === "valid-0")?.index_json).toBeNull();
    expect(rows.find((row) => row.id === "invalid-1")?.index_json).toBeNull();
    expect(
      JSON.parse(
        rows.find((row) => row.id === "no-sessions-1")?.index_json ?? "{}",
      ).sessionCount,
    ).toBeNull();
    expect(() =>
      catalog.exec(
        "UPDATE convention_revisions SET summary = 'changed' WHERE id = 'valid-1'",
      ),
    ).toThrow(/immutable/);
  } finally {
    catalog.sqlite.close();
  }
});

it("backfills listing source without changing immutable snapshots or leaking draft URLs", async () => {
  const catalog = createTestCatalog("0008");
  try {
    const base = {
      id: "staff",
      slug: "staff-con",
      name: "Staff Con",
      acronym: "",
      city: "City",
      region: "",
      country: "US",
      startsOn: "2030-01-01",
      endsOn: "2030-01-02",
      timezone: "UTC",
      venue: "",
      availability: "unknown",
      scheduleStatus: "not-released",
      revision: 2,
      sessions: [],
    };
    catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
      VALUES ('staff', 'staff-con', 'Staff Con', 'City', 'US', '2030-01-01', '2030-01-02', 'UTC', 'https://draft.example/', 'published', 'staff-con', 2, 'fixture', 'fixture', 0, 0)`);
    const snapshot = JSON.stringify(base);
    const index = JSON.stringify({
      ...base,
      sessions: undefined,
      sessionCount: 0,
    });
    catalog.exec(
      `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, index_json, source_url, summary, actor_email)
      VALUES ('old', 'staff', 1, ?, NULL, 'https://old.example/', 'Old', 'fixture')`,
      JSON.stringify({ ...base, revision: 1 }),
    );
    catalog.exec(
      `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, index_json, source_url, summary, actor_email)
      VALUES ('current', 'staff', 2, ?, ?, 'https://published.example/', 'Current', 'fixture')`,
      snapshot,
      index,
    );
    catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
      VALUES ('legacy', 'legacy-con', 'Legacy Con', 'City', 'US', '2030-01-01', '2030-01-02', 'UTC', 'https://legacy-draft.example/', 'published', 'legacy-con', 1, 'fixture', 'fixture', 0, 0)`);
    catalog.exec(
      `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, index_json, source_url, summary, actor_email)
      VALUES ('legacy-current', 'legacy', 1, ?, NULL, 'https://legacy-published.example/', 'Current', 'fixture')`,
      JSON.stringify({
        ...base,
        id: "legacy",
        slug: "legacy-con",
        name: "Legacy Con",
        revision: 1,
      }),
    );
    const migration = readFileSync(
      new URL(
        "../../drizzle/migrations/0009_listing_source.sql",
        import.meta.url,
      ),
      "utf8",
    );
    for (const statement of migration.split("--> statement-breakpoint"))
      catalog.sqlite.exec(statement);
    expect(
      catalog.rows("SELECT listing_source FROM conventions WHERE id = 'staff'"),
    ).toEqual([{ listing_source: "conpaws_staff" }]);
    expect(
      catalog.rows(
        "SELECT snapshot_json FROM convention_revisions WHERE id = 'current'",
      ),
    ).toEqual([{ snapshot_json: snapshot }]);
    expect(
      catalog.rows(
        "SELECT index_json FROM convention_revisions WHERE id = 'old'",
      ),
    ).toEqual([{ index_json: null }]);
    expect(
      catalog
        .rows<{ index_json: string }>(
          "SELECT index_json FROM convention_revisions WHERE id = 'current'",
        )
        .map((row) => JSON.parse(row.index_json)),
    ).toMatchObject([
      {
        providedBy: "conpaws_staff",
        officialUrl: "https://published.example/",
      },
    ]);
    const { listPublishedSnapshots, getPublishedSnapshot } = await import(
      "../../../api/src/catalog"
    );
    const listed = await listPublishedSnapshots(catalog.database);
    const detail = await getPublishedSnapshot(catalog.database, "staff-con");
    expect(listed.find((row) => row.id === "staff")).toMatchObject({
      providedBy: "conpaws_staff",
      officialUrl: "https://published.example/",
    });
    expect(detail).toMatchObject({
      providedBy: "conpaws_staff",
      officialUrl: "https://published.example/",
    });
    expect(listed.find((row) => row.id === "legacy")).toMatchObject({
      providedBy: "conpaws_staff",
      officialUrl: "https://legacy-published.example/",
    });
    expect(JSON.stringify({ listed, detail })).not.toContain("draft.example");
    expect(() =>
      catalog.exec(
        "UPDATE convention_revisions SET summary = 'changed' WHERE id = 'current'",
      ),
    ).toThrow(/immutable/);
    expect(() =>
      catalog.exec(
        "UPDATE conventions SET listing_source = 'unknown' WHERE id = 'staff'",
      ),
    ).toThrow();
  } finally {
    catalog.sqlite.close();
  }
});

function applyMigration(
  catalog: ReturnType<typeof createTestCatalog>,
  file: string,
) {
  const migration = readFileSync(
    new URL(`../../drizzle/migrations/${file}`, import.meta.url),
    "utf8",
  );
  for (const statement of migration.split("--> statement-breakpoint"))
    if (statement.trim()) catalog.sqlite.exec(statement);
}

describe("migration 0010 (organizations)", () => {
  const HOUR = 3_600_000;
  const NOW = Date.UTC(2026, 11, 9, 12);
  const kept = [
    ["admin_members", "email"],
    ["admin_sessions", "token_hash"],
    ["admin_invites", "email"],
    ["admin_setup", "id"],
    ["admin_sign_in_codes", "id"],
    ["convention_revisions", "id"],
    ["schedule_events", "id"],
    ["audit_log", "id"],
  ] as const;
  const sessionSchema =
    "SELECT type, name, sql FROM sqlite_master WHERE tbl_name = 'admin_sessions' OR name = 'admin_member_completes_setup' ORDER BY type, name";

  /** A console in use at 0009: owner, editor and disabled members, live sessions, an invite, cons and revisions. */
  function catalogAt0009() {
    const catalog = createTestCatalog("0009");
    for (const row of [
      ["owner@example.com", "owner", "active", 1, "first-owner-setup", "Owner"],
      ["editor@example.com", "editor", "active", 2, "owner@example.com", "Ed"],
      ["off@example.com", "editor", "disabled", 3, "owner@example.com", null],
    ]) {
      catalog.exec(
        "INSERT INTO admin_members (email, role, status, created_at, created_by, display_name) VALUES (?, ?, ?, ?, ?, ?)",
        ...row,
      );
    }
    for (const [token, email, verifiedAt] of [
      ["hash-owner", "owner@example.com", NOW],
      ["hash-owner-laptop", "owner@example.com", NOW - HOUR],
      ["hash-editor", "editor@example.com", NOW],
      ["hash-off", "off@example.com", NOW - HOUR],
    ] as const) {
      catalog.exec(
        "INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES (?, ?, ?, ?, ?)",
        token,
        email,
        verifiedAt,
        NOW + HOUR,
        verifiedAt,
      );
    }
    catalog.exec(
      "INSERT INTO admin_invites (email, role, invited_by, created_at, expires_at) VALUES ('new@example.com', 'editor', 'owner@example.com', ?, ?)",
      NOW,
      NOW + HOUR,
    );
    catalog.exec(
      "INSERT INTO admin_sign_in_codes (id, attempt_id, email, code_hash, requester, attempts, created_at, expires_at) VALUES ('code', 'attempt', 'new@example.com', ?, 'network', 0, ?, ?)",
      "0".repeat(64),
      NOW,
      NOW + HOUR,
    );
    catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
      VALUES ('published', 'published-con', 'Published Con', 'City', 'US', '2030-01-01', '2030-01-02', 'UTC', 'https://example.com/', 'published', 'published-con', 1, 'owner@example.com', 'editor@example.com', 0, 1)`);
    catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, created_by, updated_by, created_at, updated_at)
      VALUES ('draft', 'draft-con', 'Draft Con', 'City', 'US', '2031-01-01', '2031-01-02', 'UTC', 'https://example.com/', 'owner@example.com', 'owner@example.com', 0, 0)`);
    catalog.exec(
      `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, index_json, source_url, source_verified_at, summary, actor_email)
       VALUES ('published-1', 'published', 1, '{"slug":"published-con"}', '{"providedBy":"conpaws_staff"}', 'https://example.com/', '2026-12-01', 'Published', 'editor@example.com')`,
    );
    catalog.exec(
      "INSERT INTO schedule_events (id, convention_id, title, starts_at, ends_at, updated_by, updated_at) VALUES ('event', 'published', 'Opening', '2030-01-01T10:00', '2030-01-01T11:00', 'editor@example.com', 0)",
    );
    catalog.exec(
      "INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary) VALUES ('audit', 'owner@example.com', 'convention.published', 'convention', 'published', 'Published')",
    );
    return catalog;
  }

  function snapshot(catalog: ReturnType<typeof createTestCatalog>) {
    return Object.fromEntries(
      kept.map(([table, key]) => [
        table,
        catalog.rows(`SELECT * FROM ${table} ORDER BY ${key}`),
      ]),
    );
  }

  it("keeps every member, session, invite and con, and the setup latch", () => {
    const catalog = catalogAt0009();
    try {
      const before = snapshot(catalog);
      const conventionsBefore = catalog.rows(
        "SELECT * FROM conventions ORDER BY id",
      );
      const schemaBefore = catalog.rows(sessionSchema);
      expect(before.admin_setup).toEqual([{ id: 1, completed_at: 1 }]);
      expect(before.admin_sessions).toHaveLength(4);

      applyMigration(catalog, "0010_organizations.sql");

      expect(snapshot(catalog)).toEqual(before);
      expect(
        catalog
          .rows<Record<string, unknown>>(
            "SELECT * FROM conventions ORDER BY id",
          )
          .map(({ org_id, ...rest }) => {
            expect(org_id).toBeNull();
            return rest;
          }),
      ).toEqual(conventionsBefore);
      // The sessions table, its indexes and the setup trigger are recreated
      // exactly as before, and sessions still belong to their members.
      expect(catalog.rows(sessionSchema)).toEqual(schemaBefore);
      expect(
        catalog.rows(
          `SELECT s.token_hash AS token, m.role AS role, m.status AS status
           FROM admin_sessions s JOIN admin_members m ON m.email = s.email
           ORDER BY s.token_hash`,
        ),
      ).toEqual([
        { token: "hash-editor", role: "editor", status: "active" },
        { token: "hash-off", role: "editor", status: "disabled" },
        { token: "hash-owner", role: "owner", status: "active" },
        { token: "hash-owner-laptop", role: "owner", status: "active" },
      ]);
      expect(
        catalog.rows<{ table: string; on_delete: string }>(
          "PRAGMA foreign_key_list(admin_sessions)",
        ),
      ).toMatchObject([{ table: "admin_members", on_delete: "CASCADE" }]);
      expect(catalog.rows("PRAGMA foreign_key_check")).toEqual([]);
      expect(
        catalog.rows("SELECT name FROM sqlite_master WHERE name LIKE '%0010%'"),
      ).toEqual([]);
    } finally {
      catalog.sqlite.close();
    }
  });

  it("accepts the member role, refuses unknown ones and keeps the old rules", () => {
    const catalog = catalogAt0009();
    try {
      applyMigration(catalog, "0010_organizations.sql");
      addMember(catalog, "partner@example.com", "member");
      expect(
        catalog.rows(
          "SELECT role FROM admin_members WHERE email = 'partner@example.com'",
        ),
      ).toEqual([{ role: "member" }]);
      expect(() =>
        addMember(catalog, "x@example.com", "admin" as "member"),
      ).toThrow(/CHECK constraint/);
      expect(() =>
        catalog.exec(
          "UPDATE admin_members SET status = 'paused' WHERE email = 'owner@example.com'",
        ),
      ).toThrow(/CHECK constraint/);
      // Platform invites still grant only owner or editor.
      expect(() =>
        catalog.exec(
          "INSERT INTO admin_invites (email, role, invited_by, created_at, expires_at) VALUES ('m@example.com', 'member', 'owner@example.com', 0, 1)",
        ),
      ).toThrow(/CHECK constraint/);

      // The setup trigger still fires on a new membership.
      catalog.exec("DELETE FROM admin_setup");
      addMember(catalog, "later@example.com");
      expect(catalog.rows("SELECT id FROM admin_setup")).toEqual([{ id: 1 }]);

      // Deleting a member still ends their sessions.
      catalog.exec(
        "DELETE FROM admin_members WHERE email = 'editor@example.com'",
      );
      expect(
        catalog.rows(
          "SELECT token_hash FROM admin_sessions WHERE email = 'editor@example.com'",
        ),
      ).toEqual([]);
      expect(() =>
        catalog.exec(
          "UPDATE convention_revisions SET summary = 'changed' WHERE id = 'published-1'",
        ),
      ).toThrow(/immutable/);
    } finally {
      catalog.sqlite.close();
    }
  });
});

describe("organizations", () => {
  it("cascade memberships and invites, but never an attached con", () => {
    const catalog = createTestCatalog();
    addOrg(catalog, "org-a", "Fur Fest");
    addMember(catalog, "partner@example.com", "member");
    addOrgMember(catalog, "org-a", "partner@example.com", "org_owner");
    catalog.exec(
      "INSERT INTO org_invites (org_id, email, org_role, invited_by, created_at, expires_at) VALUES ('org-a', 'next@example.com', 'org_editor', 'partner@example.com', 0, 1)",
    );
    addConvention(catalog, "con-a", { orgId: "org-a" });

    expect(() => addOrg(catalog, "org-b", "FUR FEST")).toThrow(/UNIQUE/);
    expect(() => addConvention(catalog, "con-x", { orgId: "missing" })).toThrow(
      /FOREIGN KEY/,
    );
    expect(() =>
      addOrgMember(catalog, "org-a", "stranger@example.com"),
    ).toThrow(/FOREIGN KEY/);
    expect(() =>
      catalog.exec(
        "UPDATE org_members SET org_role = 'owner' WHERE org_id = 'org-a'",
      ),
    ).toThrow(/CHECK constraint/);
    expect(() =>
      catalog.exec("DELETE FROM organizations WHERE id = 'org-a'"),
    ).toThrow(/FOREIGN KEY/);

    catalog.exec("UPDATE conventions SET org_id = NULL WHERE id = 'con-a'");
    catalog.exec("DELETE FROM organizations WHERE id = 'org-a'");
    expect(catalog.rows("SELECT * FROM org_members")).toEqual([]);
    expect(catalog.rows("SELECT * FROM org_invites")).toEqual([]);
  });

  it("drop a member's org memberships with the member", () => {
    const catalog = createTestCatalog();
    addOrg(catalog, "org-a");
    addMember(catalog, "partner@example.com", "member");
    addOrgMember(catalog, "org-a", "partner@example.com");
    catalog.exec(
      "DELETE FROM admin_members WHERE email = 'partner@example.com'",
    );
    expect(catalog.rows("SELECT * FROM org_members")).toEqual([]);
  });
});
