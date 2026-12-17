import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogSchema } from "../../db/schema";
import {
  addInvite,
  addMember,
  addOrg,
  addOrgMember,
  allowMemberRole,
  createTestCatalog,
  type TestCatalog,
} from "../../test/d1-sqlite";
import { form, redirectOf } from "../../test/next-request";

const { gates, databaseMock, bindingsMock, catalogDbMock } = vi.hoisted(() => ({
  gates: {
    requireAdmin: vi.fn(),
    requireConsoleAccess: vi.fn(),
    requireConventionAccess: vi.fn(),
    requireOrgOwner: vi.fn(),
  },
  databaseMock: vi.fn(),
  bindingsMock: vi.fn(),
  catalogDbMock: vi.fn(),
}));
const requireAdminMock = gates.requireAdmin;

// The real gates run on D1 in org-isolation.test.ts. Here they are stand-ins,
// to prove each action calls the right one before anything else.
vi.mock("../../lib/auth", () => gates);
vi.mock("../../lib/db", () => ({
  getCatalogDatabase: databaseMock,
  getAdminBindings: bindingsMock,
  getCatalogDb: catalogDbMock,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((destination: string) => {
    throw new Error(`NEXT_REDIRECT:${destination}`);
  }),
}));

import * as accountActions from "./account/actions";
import * as actions from "./actions";
import * as organizationActions from "./organizations/actions";

type Gate = keyof typeof gates;

/**
 * Every exported server action, the one gate it must call first, and the
 * arguments it must pass. The con and org ids come from the submitted form,
 * so the gate, not the action, decides whether that id may be touched. A new
 * action fails this test until it is listed here.
 */
const FORM_CON = "con-from-form";
const FORM_ORG = "org-from-form";
const TEAM = ["owner", { confirmAt: "/team" }];
const CON = [FORM_CON];
const ORG_TEAM = [FORM_ORG, { confirmAt: `/organizations/${FORM_ORG}` }];
const expectedGates: Record<string, [Gate, unknown[]]> = {
  createConvention: ["requireAdmin", []],
  updateConvention: ["requireConventionAccess", CON],
  createScheduleEvent: ["requireConventionAccess", CON],
  updateScheduleEvent: ["requireConventionAccess", CON],
  publishConvention: ["requireConventionAccess", CON],
  restoreRevision: ["requireConventionAccess", CON],
  inviteAdmin: ["requireAdmin", TEAM],
  resendAdminInvite: ["requireAdmin", TEAM],
  revokeAdminInvite: ["requireAdmin", TEAM],
  updateAdminRole: ["requireAdmin", TEAM],
  createOrganization: ["requireAdmin", ["owner"]],
  renameOrganization: ["requireAdmin", ["owner"]],
  attachConvention: [
    "requireAdmin",
    ["owner", { confirmAt: "/organizations" }],
  ],
  detachConvention: [
    "requireAdmin",
    ["owner", { confirmAt: "/organizations" }],
  ],
  inviteOrgMember: ["requireOrgOwner", ORG_TEAM],
  resendOrgInvite: ["requireOrgOwner", ORG_TEAM],
  revokeOrgInvite: ["requireOrgOwner", ORG_TEAM],
  updateOrgMemberRole: ["requireOrgOwner", ORG_TEAM],
  removeOrgTeamMember: ["requireOrgOwner", ORG_TEAM],
  saveDisplayName: ["requireConsoleAccess", []],
};

describe("server action authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const gate of Object.values(gates)) {
      gate.mockRejectedValue(
        new Error("Admin access denied: identity-required"),
      );
    }
  });

  it("calls its authorization gate first in every exported action", async () => {
    const exportedActions = [actions, organizationActions, accountActions]
      .flatMap((module) => Object.entries(module))
      .filter(([, action]) => typeof action === "function");
    expect(exportedActions.map(([name]) => name).sort()).toEqual(
      Object.keys(expectedGates).sort(),
    );

    for (const [name, action] of exportedActions) {
      const [gate, args] = expectedGates[name] ?? [];
      // A hostile form: ids for a con and an org the caller may not reach.
      const formData = form({
        id: FORM_CON,
        conventionId: FORM_CON,
        orgId: FORM_ORG,
        eventId: "event-from-form",
        email: "someone@example.com",
      });
      await expect(
        (action as (data: FormData) => Promise<unknown>)(formData),
        name,
      ).rejects.toThrow("Admin access denied: identity-required");
      for (const [other, mock] of Object.entries(gates)) {
        if (other === gate) {
          expect(mock, `${name} ${other}`).toHaveBeenCalledOnce();
          expect(mock, `${name} ${other}`).toHaveBeenCalledWith(
            ...(args ?? []),
          );
        } else {
          expect(mock, `${name} ${other}`).not.toHaveBeenCalled();
        }
        mock.mockClear();
      }
      expect(databaseMock, name).not.toHaveBeenCalled();
      expect(catalogDbMock, name).not.toHaveBeenCalled();
    }
  });

  it("requires a freshly confirmed owner for every team change", async () => {
    requireAdminMock.mockResolvedValue({
      email: "owner@example.com",
      role: "owner",
      verifiedAt: Date.now(),
    });
    databaseMock.mockResolvedValue(createTestCatalog().database);
    bindingsMock.mockResolvedValue({});
    for (const action of [
      actions.inviteAdmin,
      actions.resendAdminInvite,
      actions.revokeAdminInvite,
      actions.updateAdminRole,
    ]) {
      requireAdminMock.mockClear();
      await redirectOf(() => action(new FormData()));
      expect(requireAdminMock, action.name).toHaveBeenCalledWith("owner", {
        confirmAt: "/team",
      });
    }
  });
});

describe("team changes", () => {
  const longDomain = Array(3).fill("d".repeat(63)).join(".");
  const overlongEmail = `${"a".repeat(64)}@${longDomain}.org`;
  let catalog: TestCatalog;
  let send: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    catalog = createTestCatalog();
    addMember(catalog, "owner@example.com", "owner");
    send = vi.fn(async () => ({ messageId: "m" }));
    requireAdminMock.mockResolvedValue({
      email: "owner@example.com",
      role: "owner",
      verifiedAt: Date.now(),
    });
    databaseMock.mockResolvedValue(catalog.database);
    bindingsMock.mockResolvedValue({
      ADMIN_RUNTIME_ENV: "production",
      ADMIN_PUBLIC_URL: "https://admin.conpaws.com",
      ADMIN_EMAIL_FROM: "no-reply@conpaws.com",
      ADMIN_EMAIL: { send },
    });
  });

  it("invites someone and emails them a sign-in link", async () => {
    await expect(
      redirectOf(() =>
        actions.inviteAdmin(form({ email: "New@Example.com", role: "editor" })),
      ),
    ).resolves.toBe("/team?saved=invite");
    expect(
      catalog.rows("SELECT email, role, invited_by FROM admin_invites"),
    ).toEqual([
      {
        email: "new@example.com",
        role: "editor",
        invited_by: "owner@example.com",
      },
    ]);
    expect(catalog.rows("SELECT action FROM audit_log")).toEqual([
      { action: "admin.invited" },
    ]);
    const message = send.mock.calls[0]?.[0] as { to: string; text: string };
    expect(message.to).toBe("new@example.com");
    // The address rides after `#`, so it never reaches the Worker's logs.
    expect(message.text).toContain(
      "https://admin.conpaws.com/sign-in#email=new%40example.com",
    );
    expect(message.text).not.toContain("?email=");
  });

  it("keeps the invite and says so when the email does not send", async () => {
    send.mockRejectedValue(Object.assign(new Error("x"), { code: "E_X" }));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await expect(
      redirectOf(() =>
        actions.inviteAdmin(form({ email: "new@example.com", role: "editor" })),
      ),
    ).resolves.toBe("/team?saved=invite-unsent");
    expect(catalog.rows("SELECT email FROM admin_invites")).toHaveLength(1);
  });

  it("will not invite someone who is already on the team", async () => {
    addMember(catalog, "off@example.com", "editor", "disabled");
    await expect(
      redirectOf(() =>
        actions.inviteAdmin(form({ email: "off@example.com", role: "owner" })),
      ),
    ).resolves.toBe("/team?error=member");
    expect(catalog.rows("SELECT * FROM admin_invites")).toEqual([]);
    expect(catalog.rows("SELECT * FROM audit_log")).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects a bad address or role", async () => {
    for (const values of [
      { email: "nope", role: "editor" },
      { email: overlongEmail, role: "editor" },
      { email: "a@example.com", role: "admin" },
    ]) {
      await expect(
        redirectOf(() => actions.inviteAdmin(form(values))),
      ).resolves.toBe("/team?error=invalid");
    }
    expect(catalog.rows("SELECT * FROM admin_invites")).toEqual([]);
    expect(catalog.rows("SELECT * FROM audit_log")).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it("renews an invite when resending it", async () => {
    addInvite(catalog, "late@example.com", { role: "owner", expiresAt: 1 });
    await expect(
      redirectOf(() =>
        actions.resendAdminInvite(form({ email: "late@example.com" })),
      ),
    ).resolves.toBe("/team?saved=invite");
    const [invite] = catalog.rows<{ expires_at: number; role: string }>(
      "SELECT expires_at, role FROM admin_invites",
    );
    expect(invite?.role).toBe("owner");
    expect(invite?.expires_at).toBeGreaterThan(Date.now());
    expect(send).toHaveBeenCalledOnce();
    await expect(
      redirectOf(() =>
        actions.resendAdminInvite(form({ email: "gone@example.com" })),
      ),
    ).resolves.toBe("/team?error=invite-missing");
  });

  it("will not resend an invite to someone who is already a member", async () => {
    // Left over from before they joined through an org invite.
    addMember(catalog, "joined@example.com", "member");
    addInvite(catalog, "joined@example.com", { role: "editor", expiresAt: 1 });
    await expect(
      redirectOf(() =>
        actions.resendAdminInvite(form({ email: "joined@example.com" })),
      ),
    ).resolves.toBe("/team?error=member");
    expect(catalog.rows("SELECT expires_at FROM admin_invites")).toEqual([
      { expires_at: 1 },
    ]);
    expect(catalog.rows("SELECT * FROM audit_log")).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it("can withdraw an old unusable address but cannot renew it", async () => {
    addInvite(catalog, overlongEmail, { role: "editor", expiresAt: 1 });
    const inviteForm = form({ email: overlongEmail });
    await expect(
      redirectOf(() => actions.resendAdminInvite(inviteForm)),
    ).resolves.toBe("/team?error=invalid");
    expect(catalog.rows("SELECT expires_at FROM admin_invites")).toEqual([
      { expires_at: 1 },
    ]);
    expect(send).not.toHaveBeenCalled();
    await expect(
      redirectOf(() => actions.revokeAdminInvite(inviteForm)),
    ).resolves.toBe("/team?saved=revoked");
    expect(catalog.rows("SELECT * FROM admin_invites")).toEqual([]);
  });

  it("withdraws an invite and the codes already sent for it", async () => {
    addInvite(catalog, "new@example.com", { expiresAt: Date.now() + 60_000 });
    catalog.exec(
      "INSERT INTO admin_sign_in_codes (id, attempt_id, email, code_hash, created_at, expires_at) VALUES ('c', 'a', 'new@example.com', 'x', ?, ?)",
      Date.now(),
      Date.now() + 60_000,
    );
    await expect(
      redirectOf(() =>
        actions.revokeAdminInvite(form({ email: "new@example.com" })),
      ),
    ).resolves.toBe("/team?saved=revoked");
    expect(catalog.rows("SELECT * FROM admin_invites")).toEqual([]);
    expect(
      catalog.rows("SELECT consumed_at FROM admin_sign_in_codes")[0],
    ).toEqual({ consumed_at: expect.any(Number) });
    expect(catalog.rows("SELECT action FROM audit_log")).toEqual([
      { action: "admin.invite-revoked" },
    ]);
  });

  it("signs someone out everywhere when their access is turned off", async () => {
    addMember(catalog, "editor@example.com", "editor");
    catalog.exec(
      "INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES ('h1', 'editor@example.com', 0, ?, 0), ('h2', 'owner@example.com', 0, ?, 0)",
      Date.now() + 60_000,
      Date.now() + 60_000,
    );
    await expect(
      redirectOf(() =>
        actions.updateAdminRole(
          form({
            email: "editor@example.com",
            role: "editor",
            status: "disabled",
          }),
        ),
      ),
    ).resolves.toBe("/team?saved=role");
    expect(catalog.rows("SELECT email FROM admin_sessions")).toEqual([
      { email: "owner@example.com" },
    ]);
  });

  it("retires outstanding codes on disable and keeps other members' codes usable", async () => {
    addMember(catalog, "editor@example.com", "editor");
    for (const id of ["editor", "owner"]) {
      catalog.exec(
        "INSERT INTO admin_sign_in_codes (id, attempt_id, email, code_hash, created_at, expires_at) VALUES (?, ?, ?, 'x', ?, ?)",
        id,
        id,
        `${id}@example.com`,
        Date.now(),
        Date.now() + 60_000,
      );
    }
    for (const status of ["disabled", "active"]) {
      await redirectOf(() =>
        actions.updateAdminRole(
          form({ email: "editor@example.com", role: "editor", status }),
        ),
      );
    }
    expect(
      catalog.rows(
        "SELECT id, consumed_at FROM admin_sign_in_codes ORDER BY id",
      ),
    ).toEqual([
      { id: "editor", consumed_at: expect.any(Number) },
      { id: "owner", consumed_at: null },
    ]);
  });

  it("keeps sessions for a role change that leaves access on", async () => {
    addMember(catalog, "editor@example.com", "editor");
    catalog.exec(
      "INSERT INTO admin_sessions (token_hash, email, created_at, expires_at, verified_at) VALUES ('h1', 'editor@example.com', 0, ?, 0)",
      Date.now() + 60_000,
    );
    await redirectOf(() =>
      actions.updateAdminRole(
        form({ email: "editor@example.com", role: "owner", status: "active" }),
      ),
    );
    expect(catalog.rows("SELECT email FROM admin_sessions")).toHaveLength(1);
  });

  it("does not turn org staff into platform staff from the team page", async () => {
    allowMemberRole(catalog);
    addOrg(catalog, "org-a");
    addMember(catalog, "partner@example.com", "member");
    addMember(catalog, "fenced@example.com", "member", "disabled");
    addOrgMember(catalog, "org-a", "partner@example.com", "org_editor");
    addOrgMember(catalog, "org-a", "fenced@example.com", "org_editor");
    const attempts = [
      { email: "partner@example.com", role: "owner", status: "disabled" },
      { email: "partner@example.com", role: "editor", status: "active" },
      { email: "fenced@example.com", role: "owner", status: "active" },
    ];
    for (const attempt of attempts) {
      await expect(
        redirectOf(() => actions.updateAdminRole(form(attempt))),
        attempt.email,
      ).resolves.toBe("/team?error=org-member");
    }
    expect(
      catalog.rows(
        "SELECT email, role, status FROM admin_members WHERE role = 'member' ORDER BY email",
      ),
    ).toEqual([
      { email: "fenced@example.com", role: "member", status: "disabled" },
      { email: "partner@example.com", role: "member", status: "active" },
    ]);
    expect(catalog.rows("SELECT action FROM audit_log")).toEqual([]);

    // Owners and editors keep their own error and behavior.
    catalog.exec(
      "UPDATE admin_members SET status = 'disabled' WHERE email = 'owner@example.com'",
    );
    addMember(catalog, "solo@example.com", "owner");
    await expect(
      redirectOf(() =>
        actions.updateAdminRole(
          form({ email: "solo@example.com", role: "editor", status: "active" }),
        ),
      ),
    ).resolves.toBe("/team?error=last-owner");
  });

  it("still protects the last active owner", async () => {
    await expect(
      redirectOf(() =>
        actions.updateAdminRole(
          form({
            email: "owner@example.com",
            role: "editor",
            status: "active",
          }),
        ),
      ),
    ).resolves.toBe("/team?error=self");
  });
});

describe("public slug ownership", () => {
  let catalog: TestCatalog;
  const purgeCatalog = vi.fn(
    async (): Promise<{
      success: boolean;
      errors: { code: number; message: string }[];
    }> => ({ success: true, errors: [] }),
  );

  afterEach(() => {
    vi.restoreAllMocks();
    catalog.sqlite.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    purgeCatalog.mockReset();
    purgeCatalog.mockResolvedValue({ success: true, errors: [] });
    bindingsMock.mockResolvedValue({ CATALOG_API: { purge: purgeCatalog } });
    catalog = createTestCatalog();
    gates.requireConventionAccess.mockImplementation(
      async (conventionId: string) => ({
        email: "owner@example.com",
        displayName: null,
        role: "editor",
        verifiedAt: Date.now(),
        conventionId,
        orgId: null,
        via: "platform",
        orgRole: null,
      }),
    );
    databaseMock.mockResolvedValue(catalog.database);
    catalogDbMock.mockResolvedValue(
      drizzle(catalog.database, { schema: catalogSchema }),
    );
  });

  function insertDraft(input: { id: string; slug: string; name: string }) {
    catalog.exec(
      `INSERT INTO conventions (
        id, slug, name, city, country, starts_on, ends_on, timezone,
        official_url, schedule_status, source_verified_at, status,
        created_by, updated_by, created_at, updated_at
      ) VALUES (?, ?, ?, 'Austin', 'US', '2030-10-12', '2030-10-14',
        'America/Chicago', 'https://example.com', 'not-released', '2020-01-01',
        'draft', 'owner@example.com', 'owner@example.com', 1000, 1000)`,
      input.id,
      input.slug,
      input.name,
    );
  }

  function convention(id: string) {
    return catalog.rows<{
      status: string;
      slug: string;
      published_slug: string | null;
      published_revision: number | null;
      updated_at: number;
    }>(
      `SELECT status, slug, published_slug, published_revision, updated_at
       FROM conventions WHERE id = ?`,
      id,
    )[0];
  }

  it("returns the previous owner of a public URL to draft", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    await expect(
      redirectOf(() =>
        actions.publishConvention(
          form({
            id: "a",
            updatedAt: "1000",
            publishedRevision: "0",
            summary: "First public edition",
          }),
        ),
      ),
    ).resolves.toMatch(/\/conventions\/a\?published=/);
    catalog.exec("UPDATE conventions SET slug = 'pawcon-2027' WHERE id = 'a'");
    insertDraft({ id: "b", slug: "pawcon", name: "Paw Con Again" });
    const updatedAt = Date.now();
    insertDraft({ id: "unrelated", slug: "other", name: "Other Draft" });
    catalog.exec(
      "UPDATE conventions SET updated_at = ? WHERE id = 'unrelated'",
      updatedAt,
    );
    vi.spyOn(Date, "now").mockReturnValue(updatedAt);

    await expect(
      redirectOf(() =>
        actions.publishConvention(
          form({
            id: "b",
            updatedAt: "1000",
            publishedRevision: "0",
            summary: "Took the public URL",
          }),
        ),
      ),
    ).resolves.toMatch(/\/conventions\/b\?published=/);

    expect(convention("a")).toMatchObject({
      status: "draft",
      slug: "pawcon-2027",
      published_slug: null,
      published_revision: 1,
    });
    expect(convention("b")).toMatchObject({
      status: "published",
      slug: "pawcon",
      published_slug: "pawcon",
    });
    expect(
      catalog.rows<{ resource_id: string }>(
        "SELECT resource_id FROM audit_log WHERE action = 'convention.unpublished'",
      ),
    ).toEqual([{ resource_id: "a" }]);
  });

  it("publishes a correction that only updates the organizer source", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: "1000",
          publishedRevision: "0",
          summary: "First public edition",
        }),
      ),
    );
    const published = convention("a");
    catalog.exec(
      "UPDATE conventions SET official_url = 'https://organizer.example', source_verified_at = '2026-12-01' WHERE id = 'a'",
    );

    await expect(
      redirectOf(() =>
        actions.publishConvention(
          form({
            id: "a",
            updatedAt: String(published?.updated_at),
            publishedRevision: "1",
            summary: "Checked the organizer site again",
          }),
        ),
      ),
    ).resolves.toMatch(/\/conventions\/a\?published=2/);

    expect(
      catalog.rows<{ source_url: string; source_verified_at: string }>(
        "SELECT source_url, source_verified_at FROM convention_revisions WHERE convention_id = 'a' AND revision = 2",
      ),
    ).toEqual([
      {
        source_url: "https://organizer.example",
        source_verified_at: "2026-12-01",
      },
    ]);
  });

  it("writes index rows on publish and restore", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: "1000",
          publishedRevision: "0",
          summary: "First public edition",
        }),
      ),
    );
    const first = convention("a");
    catalog.exec(
      "UPDATE conventions SET name = 'Paw Con Updated' WHERE id = 'a'",
    );
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: String(first?.updated_at),
          publishedRevision: "1",
          summary: "Second public edition",
        }),
      ),
    );
    const second = convention("a");
    await redirectOf(() =>
      actions.restoreRevision(
        form({
          id: "a",
          revision: "1",
          updatedAt: String(second?.updated_at),
          publishedRevision: "2",
        }),
      ),
    );
    const indexes = catalog.rows<{ revision: number; index_json: string }>(
      "SELECT revision, index_json FROM convention_revisions WHERE convention_id = 'a' ORDER BY revision",
    );
    expect(
      indexes.map((row) => ({
        revision: row.revision,
        index: JSON.parse(row.index_json),
      })),
    ).toMatchObject([
      { revision: 1, index: { name: "Paw Con", sessionCount: 0 } },
      { revision: 2, index: { name: "Paw Con Updated", sessionCount: 0 } },
      { revision: 3, index: { name: "Paw Con", sessionCount: 0 } },
    ]);
  });

  it("refuses a restore that would reuse another convention's slug", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: "1000",
          publishedRevision: "0",
          summary: "First public edition",
        }),
      ),
    );
    const afterFirst = convention("a");
    catalog.exec(
      "UPDATE conventions SET name = 'Paw Con 2027', slug = 'pawcon-2027' WHERE id = 'a'",
    );
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: String(afterFirst?.updated_at),
          publishedRevision: "1",
          summary: "Renamed the public URL",
        }),
      ),
    );
    insertDraft({ id: "b", slug: "pawcon", name: "Other Paw Con" });
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "b",
          updatedAt: "1000",
          publishedRevision: "0",
          summary: "Published the old URL",
        }),
      ),
    );
    const beforeRestore = convention("a");

    await expect(
      redirectOf(() =>
        actions.restoreRevision(
          form({
            id: "a",
            revision: "1",
            updatedAt: String(beforeRestore?.updated_at),
            publishedRevision: String(beforeRestore?.published_revision),
          }),
        ),
      ),
    ).resolves.toBe("/conventions/a?error=slug");

    expect(convention("a")).toMatchObject({
      slug: "pawcon-2027",
      published_slug: "pawcon-2027",
      status: "published",
    });
    expect(convention("b")).toMatchObject({
      slug: "pawcon",
      published_slug: "pawcon",
      status: "published",
    });
  });

  it("purges the list, convention id, and slugs after publish and restore", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: "1000",
          publishedRevision: "0",
          summary: "First public edition",
        }),
      ),
    );
    expect(purgeCatalog).toHaveBeenCalledTimes(1);
    expect(purgeCatalog).toHaveBeenCalledWith(["catalog-index", "a", "pawcon"]);
    purgeCatalog.mockClear();

    const published = convention("a");
    await expect(
      redirectOf(() =>
        actions.publishConvention(
          form({
            id: "a",
            updatedAt: String(published?.updated_at),
            publishedRevision: "1",
            summary: "Nothing actually changed",
          }),
        ),
      ),
    ).resolves.toBe("/conventions/a?error=no-changes");
    expect(purgeCatalog).not.toHaveBeenCalled();

    catalog.exec(
      "UPDATE conventions SET name = 'Paw Con Updated' WHERE id = 'a'",
    );
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: String(published?.updated_at),
          publishedRevision: "1",
          summary: "Renamed the convention",
        }),
      ),
    );
    expect(purgeCatalog).toHaveBeenCalledWith(["catalog-index", "a", "pawcon"]);
    purgeCatalog.mockClear();

    const renamed = convention("a");
    catalog.exec("UPDATE conventions SET slug = 'pawcon-2027' WHERE id = 'a'");
    await redirectOf(() =>
      actions.publishConvention(
        form({
          id: "a",
          updatedAt: String(renamed?.updated_at),
          publishedRevision: String(renamed?.published_revision),
          summary: "Moved the public URL",
        }),
      ),
    );
    expect(purgeCatalog).toHaveBeenCalledWith([
      "catalog-index",
      "a",
      "pawcon-2027",
      "pawcon",
    ]);
    purgeCatalog.mockClear();

    const moved = convention("a");
    await redirectOf(() =>
      actions.restoreRevision(
        form({
          id: "a",
          revision: "1",
          updatedAt: String(moved?.updated_at),
          publishedRevision: String(moved?.published_revision),
        }),
      ),
    );
    expect(purgeCatalog).toHaveBeenCalledWith([
      "catalog-index",
      "a",
      "pawcon",
      "pawcon-2027",
    ]);
  });

  it("keeps a publish when the catalog purge is rate limited", async () => {
    insertDraft({ id: "a", slug: "pawcon", name: "Paw Con" });
    purgeCatalog.mockResolvedValueOnce({
      success: false,
      errors: [{ code: 1134, message: "Unable to purge, rate limit reached." }],
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      redirectOf(() =>
        actions.publishConvention(
          form({
            id: "a",
            updatedAt: "1000",
            publishedRevision: "0",
            summary: "First public edition",
          }),
        ),
      ),
    ).resolves.toMatch(/\/conventions\/a\?published=1/);

    expect(convention("a")).toMatchObject({
      status: "published",
      published_slug: "pawcon",
    });
    expect(purgeCatalog).toHaveBeenCalledWith(["catalog-index", "a", "pawcon"]);
    expect(error).toHaveBeenCalledWith(
      "Catalog cache purge was not accepted.",
      [{ code: 1134, message: "Unable to purge, rate limit reached." }],
    );
  });
});
