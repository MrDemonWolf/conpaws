import { readFileSync } from "node:fs";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import {
  adminInvites,
  adminSessions,
  adminSetup,
  adminSignInCodes,
} from "../db/schema";
import { addMember, createTestCatalog } from "./d1-sqlite";

describe("the catalog migrations", () => {
  it("create the sign-in tables with the columns the Drizzle schema declares", () => {
    const catalog = createTestCatalog();
    for (const table of [
      adminInvites,
      adminSignInCodes,
      adminSessions,
      adminSetup,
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
