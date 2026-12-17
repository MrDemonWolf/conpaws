/**
 * Org isolation (#160), end to end on the D1 stand-in: two partner orgs, A
 * and B, with a published con and a draft each, plus a staff con with no org.
 *
 * Only the request is a stand-in: the cookie jar, the Worker context that
 * carries the D1 binding, and Next's redirect/notFound throws. The gates in
 * lib/auth, the scoped queries, the pages and the server actions all run for
 * real, so no test here can pass because the check under test was mocked.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addMember,
  addOrg,
  addOrgMember,
  createTestCatalog,
  type TestCatalog,
} from "../../test/d1-sqlite";
import {
  createRequestState,
  form,
  type RequestState,
  redirectOf,
} from "../../test/next-request";

const request = vi.hoisted(() => ({ current: null as RequestState | null }));
const { NOT_FOUND } = vi.hoisted(() => ({
  NOT_FOUND: "NEXT_HTTP_ERROR_FALLBACK;404",
}));

vi.mock("next/headers", () => ({
  cookies: async () => request.current?.cookies,
  headers: async () => request.current?.headers,
}));
vi.mock("next/navigation", () => ({
  redirect: (destination: string) => {
    throw new Error(`NEXT_REDIRECT:${destination}`);
  },
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => request.current?.context(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { requireConsoleAccess, requireOrgOwner } from "../../lib/auth";
import { actorLabel, ORG_INVITE_LIMITS } from "../../lib/orgs";
import {
  getActorDirectory,
  getConventionCounts,
  getConventions,
  getDashboardData,
  getOrgTeam,
  getRecentActivity,
} from "../../lib/queries";
import { admitMember, SIGN_IN_POLICY, startSession } from "../../lib/sign-in";
import { saveDisplayName } from "./account/actions";
import AccountPage from "./account/page";
import * as actions from "./actions";
import ActivityPage from "./activity/page";
import ConventionWorkspacePage from "./conventions/[id]/page";
import NewConventionPage from "./conventions/new/page";
import ConventionsPage from "./conventions/page";
import OrganizationPage from "./organizations/[id]/page";
import * as orgActions from "./organizations/actions";
import OverviewPage from "./overview/page";
import TeamPage from "./team/page";

const SESSION = "__Host-conpaws_admin_session";
const OWNER = "owner@example.com";
const EDITOR = "editor@example.com";
const A_OWNER = "a-owner@example.com";
const A_EDITOR = "a-editor@example.com";
const B_OWNER = "b-owner@example.com";
const B_EDITOR = "b-editor@example.com";
const LONELY = "lonely@example.com";
const A_OFF = "a-off@example.com";

/** Names that must never appear on a page org A staff can open. */
const B_NAMES = ["Beta Howl Con", "Beta Draft Fest", "Staff Listed Con"];
const A_NAMES = ["Alpha Paws Con", "Alpha Draft Fest"];

let catalog: TestCatalog;
let state: RequestState;
let send: ReturnType<typeof vi.fn>;
const tokens = new Map<string, string>();

async function person(
  email: string,
  role: "owner" | "editor" | "member",
  org?: { id: string; role: "org_owner" | "org_editor" },
  verifiedAgoMs = 0,
) {
  addMember(catalog, email, role);
  if (org) addOrgMember(catalog, org.id, email, org.role);
  const token = await startSession({
    database: catalog.database,
    email,
    now: Date.now() - verifiedAgoMs,
  });
  if (!token) throw new Error(`expected a session for ${email}`);
  tokens.set(email, token);
}

function as(email: string) {
  const token = tokens.get(email);
  if (!token) throw new Error(`no session for ${email}`);
  state.jar.set(SESSION, token);
}

function signedOut() {
  state.jar.clear();
}

function addCon(id: string, name: string, orgId: string | null) {
  catalog.exec(
    `INSERT INTO conventions (
       id, slug, name, city, country, starts_on, ends_on, timezone,
       official_url, schedule_status, source_verified_at, org_id,
       listing_source, created_by, updated_by, created_at, updated_at
     ) VALUES (?, ?, ?, 'Sample City', 'US', '2030-03-01', '2030-03-03', 'UTC',
       'https://example.com/', 'not-released', '2026-01-01', ?, ?,
       'owner@example.com', 'owner@example.com', 1000, 1000)`,
    id,
    id,
    name,
    orgId,
    orgId ? "organizer" : "conpaws_staff",
  );
  // Recorded as attachConvention records it: org staff read a con's history
  // from its latest hand-over on.
  if (orgId) {
    catalog.exec(
      `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
       VALUES (?, 'owner@example.com', 'convention.org-attached', 'convention', ?, ?)`,
      crypto.randomUUID(),
      id,
      `Handed ${name} to ${orgId}`,
    );
  }
}

function addEvent(conventionId: string, id: string) {
  catalog.exec(
    `INSERT INTO schedule_events (id, convention_id, title, starts_at, ends_at, updated_by, updated_at)
     VALUES (?, ?, ?, '2030-03-01T10:00', '2030-03-01T11:00', 'owner@example.com', 1000)`,
    id,
    conventionId,
    `Opening of ${conventionId}`,
  );
  catalog.exec(
    "UPDATE conventions SET schedule_status = 'partial' WHERE id = ?",
    conventionId,
  );
}

function audit(
  action: string,
  resourceType: string,
  resourceId: string,
  summary: string,
) {
  catalog.exec(
    `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
     VALUES (?, 'owner@example.com', ?, ?, ?, ?)`,
    crypto.randomUUID(),
    action,
    resourceType,
    resourceId,
    summary,
  );
}

function con(id: string) {
  return catalog.rows<{
    name: string;
    slug: string;
    status: string;
    org_id: string | null;
    listing_source: string;
    updated_at: number;
    published_revision: number | null;
    published_slug: string | null;
  }>("SELECT * FROM conventions WHERE id = ?", id)[0];
}

function eventRow(id: string) {
  return catalog.rows<{ title: string; updated_at: number }>(
    "SELECT title, updated_at FROM schedule_events WHERE id = ?",
    id,
  )[0];
}

async function publish(id: string, summary = "Published for attendees") {
  const row = con(id);
  return redirectOf(() =>
    actions.publishConvention(
      form({
        id,
        updatedAt: String(row?.updated_at),
        publishedRevision: String(row?.published_revision ?? 0),
        summary,
      }),
    ),
  );
}

const TABLES = [
  "admin_setup",
  "admin_members",
  "admin_invites",
  "admin_sessions",
  "admin_sign_in_codes",
  "organizations",
  "org_members",
  "org_invites",
  "org_invite_sends",
  "conventions",
  "schedule_events",
  "convention_revisions",
  "audit_log",
];

/** Every row in the catalog, to prove a refused request changed nothing. */
function dump() {
  return Object.fromEntries(
    TABLES.map((table) => [
      table,
      catalog.rows(`SELECT * FROM ${table} ORDER BY rowid`),
    ]),
  );
}

async function html(page: Promise<ReactElement> | ReactElement) {
  return renderToStaticMarkup(await page);
}

/** Whether the text appears on its own, so owner@ is not found in a-owner@. */
function mentions(page: string, text: string) {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.-])${escaped}`).test(page);
}

const noSearch = () => Promise.resolve({});

function conventionPage(id: string) {
  return ConventionWorkspacePage({
    params: Promise.resolve({ id }),
    searchParams: noSearch(),
  });
}

/** A valid details form for this con, as its own page would submit it. */
function detailsForm(id: string, overrides: Record<string, string> = {}) {
  const row = con(id);
  return form({
    id,
    updatedAt: String(row?.updated_at ?? 1000),
    name: row?.name ?? "Unknown Con",
    acronym: "",
    slug: row?.slug ?? "unknown-con",
    city: "Sample City",
    region: "",
    country: "US",
    startsOn: "2030-03-01",
    endsOn: "2030-03-03",
    timezone: "UTC",
    venue: "",
    officialUrl: "https://example.com/",
    availability: "unknown",
    scheduleStatus: "partial",
    sourceVerifiedAt: "2026-01-01",
    ...overrides,
  });
}

/**
 * Every con-scoped action, aimed at one con. Each form is built when it runs,
 * from the con's current row, so it is exactly what that con's own page
 * would submit: the only thing wrong with it is who sends it.
 */
function conActions(id: string, eventId: string) {
  const updatedAt = () => String(con(id)?.updated_at ?? 1000);
  const revision = () => String(con(id)?.published_revision ?? 0);
  return {
    updateConvention: () =>
      actions.updateConvention(detailsForm(id, { name: "Taken Over Con" })),
    createScheduleEvent: () =>
      actions.createScheduleEvent(
        form({
          conventionId: id,
          updatedAt: updatedAt(),
          title: "Planted session",
          startsAt: "2030-03-01T12:00",
          endsAt: "2030-03-01T13:00",
        }),
      ),
    updateScheduleEvent: () =>
      actions.updateScheduleEvent(
        form({
          conventionId: id,
          eventId,
          eventUpdatedAt: String(eventRow(eventId)?.updated_at ?? 1000),
          conventionUpdatedAt: updatedAt(),
          title: "Renamed session",
          startsAt: "2030-03-01T10:00",
          endsAt: "2030-03-01T11:00",
        }),
      ),
    publishConvention: () =>
      actions.publishConvention(
        form({
          id,
          updatedAt: updatedAt(),
          publishedRevision: revision(),
          summary: "Published by someone else",
        }),
      ),
    restoreRevision: () =>
      actions.restoreRevision(
        form({
          id,
          revision: "1",
          updatedAt: updatedAt(),
          publishedRevision: revision(),
        }),
      ),
  };
}

beforeEach(async () => {
  catalog = createTestCatalog();
  state = createRequestState();
  send = vi.fn(async () => ({ messageId: "m" }));
  state.env = {
    CATALOG_DB: catalog.database,
    ADMIN_RUNTIME_ENV: "production",
    ADMIN_PUBLIC_URL: "https://admin.conpaws.com",
    ADMIN_EMAIL_FROM: "no-reply@conpaws.com",
    ADMIN_EMAIL: { send },
    CATALOG_API: {
      purge: async () => ({ success: true, errors: [] }),
    },
  };
  request.current = state;
  tokens.clear();

  addOrg(catalog, "org-a", "Alpha Team");
  addOrg(catalog, "org-b", "Beta Team");
  await person(OWNER, "owner");
  await person(EDITOR, "editor");
  await person(A_OWNER, "member", { id: "org-a", role: "org_owner" });
  await person(A_EDITOR, "member", { id: "org-a", role: "org_editor" });
  await person(B_OWNER, "member", { id: "org-b", role: "org_owner" });
  await person(B_EDITOR, "member", { id: "org-b", role: "org_editor" });
  await person(LONELY, "member");
  await person(A_OFF, "member", { id: "org-a", role: "org_editor" });
  catalog.exec(
    "UPDATE admin_members SET status = 'disabled' WHERE email = ?",
    A_OFF,
  );

  addCon("con-a", "Alpha Paws Con", "org-a");
  addCon("con-a-draft", "Alpha Draft Fest", "org-a");
  addCon("con-b", "Beta Howl Con", "org-b");
  addCon("con-b-draft", "Beta Draft Fest", "org-b");
  addCon("con-staff", "Staff Listed Con", null);
  addEvent("con-a", "ev-a");
  addEvent("con-b", "ev-b");
  addEvent("con-staff", "ev-staff");

  // Published by the platform owner through the real action: revision 1 for
  // each, and a second revision for con-b only.
  as(OWNER);
  for (const id of ["con-a", "con-b", "con-staff"]) {
    expect(await publish(id)).toContain("?published=1");
  }
  catalog.exec("UPDATE conventions SET venue = 'Hall B' WHERE id = 'con-b'");
  expect(await publish("con-b", "Added the venue")).toContain("?published=2");

  audit(
    "convention.created",
    "convention",
    "con-a-draft",
    "Created Alpha Draft Fest",
  );
  audit(
    "convention.created",
    "convention",
    "con-b-draft",
    "Created Beta Draft Fest",
  );
  audit(
    "org.invited",
    "organization",
    "org-a",
    "Invited alpha-new@example.com as org editor",
  );
  audit(
    "org.invited",
    "organization",
    "org-b",
    "Invited beta-new@example.com as org editor",
  );
  audit(
    "admin.invited",
    "admin_invite",
    "platform-new@example.com",
    "Invited platform-new@example.com as editor",
  );
  signedOut();
});

describe("list pages and their queries", () => {
  it("lists only org A's cons to org A staff", async () => {
    for (const email of [A_EDITOR, A_OWNER]) {
      as(email);
      const { scope } = await requireConsoleAccess();
      expect(
        (await getConventions(scope)).map((row) => row.id),
        email,
      ).toEqual(["con-a-draft", "con-a"]);
      expect(await getConventions(scope, { query: "Beta" }), "search").toEqual(
        [],
      );
      expect(
        (await getConventions(scope, { status: "published" })).map(
          (row) => row.id,
        ),
      ).toEqual(["con-a"]);

      const page = await html(
        ConventionsPage({ searchParams: Promise.resolve({}) }),
      );
      for (const name of A_NAMES) expect(page, name).toContain(name);
      for (const name of B_NAMES) expect(page, name).not.toContain(name);
      expect(page, "no New convention").not.toContain(
        'href="/conventions/new"',
      );
    }

    as(B_EDITOR);
    const { scope } = await requireConsoleAccess();
    expect((await getConventions(scope)).map((row) => row.id)).toEqual([
      "con-b-draft",
      "con-b",
    ]);
  });

  it("counts only matching, in-scope conventions for every status", async () => {
    as(A_EDITOR);
    const { scope } = await requireConsoleAccess();
    const none = { all: 0, draft: 0, published: 0, archived: 0 };
    expect(await getConventionCounts(scope)).toEqual({
      ...none,
      all: 2,
      draft: 1,
      published: 1,
    });
    expect(await getConventionCounts(scope, " Draft ")).toEqual({
      ...none,
      all: 1,
      draft: 1,
    });
    expect(await getConventionCounts(scope, "Beta")).toEqual(none);
    expect(
      await getConventionCounts({ kind: "org", orgIds: [], ownedOrgIds: [] }),
    ).toEqual(none);

    catalog.exec(
      "UPDATE conventions SET status = 'archived' WHERE id = 'con-a-draft'",
    );
    expect(await getConventionCounts(scope, "Sample City")).toEqual({
      ...none,
      all: 2,
      archived: 1,
      published: 1,
    });
  });

  it("sorts scoped results and labels single days and cross-year ranges accurately", async () => {
    as(A_EDITOR);
    const { scope } = await requireConsoleAccess();
    catalog.exec(
      "UPDATE conventions SET ends_on = starts_on WHERE id = 'con-a-draft'",
    );
    catalog.exec(
      "UPDATE conventions SET starts_on = '2030-12-31', ends_on = '2031-01-02' WHERE id = 'con-a'",
    );
    const rows = await getConventions(scope, { newestFirst: true });
    expect(rows.map(({ id }) => id)).toEqual(["con-a", "con-a-draft"]);
    const page = await html(
      ConventionsPage({ searchParams: Promise.resolve({ order: "desc" }) }),
    );
    expect(page).toContain("Dec 31, 2030 – Jan 2, 2031");
    expect(page).not.toContain("1–1");
    expect(page).not.toContain("31–2");
  });

  it("limits every overview count, draft, upcoming con and activity row to org A", async () => {
    as(A_EDITOR);
    const { scope } = await requireConsoleAccess();
    const data = await getDashboardData(scope);
    expect(data).toMatchObject({
      published: 1,
      drafts: 1,
      sessions: 1,
      // a-owner and a-editor; the disabled a-off is not counted.
      members: 2,
    });
    expect(data.upcoming.map((row) => row.id)).toEqual(["con-a"]);
    expect(data.draftItems.map((row) => row.id)).toEqual(["con-a-draft"]);
    expect(data.recent.length).toBeGreaterThan(0);
    for (const row of data.recent) {
      expect(
        (row.resourceType === "convention" &&
          ["con-a", "con-a-draft"].includes(row.resourceId)) ||
          (row.resourceType === "organization" && row.resourceId === "org-a"),
        row.summary,
      ).toBe(true);
    }

    const page = await html(OverviewPage());
    for (const name of B_NAMES) expect(page, name).not.toContain(name);
    expect(page).not.toContain("beta-new@example.com");
    expect(page).not.toContain('href="/conventions/new"');
    expect(page).toContain("Alpha Paws Con");
  });

  it("shows org A only its cons' history and its own team events", async () => {
    as(A_OWNER);
    const { scope } = await requireConsoleAccess();
    const entries = await getRecentActivity(scope);
    expect(entries.map((row) => row.summary).sort()).toEqual(
      [
        "Created Alpha Draft Fest",
        "Invited alpha-new@example.com as org editor",
        "Published Alpha Paws Con revision 1",
      ].sort(),
    );
    expect(entries.some((row) => row.action === "admin.signed-in")).toBe(false);

    const page = await html(ActivityPage());
    for (const text of [
      ...B_NAMES,
      "beta-new@example.com",
      "platform-new@example.com",
      "admin.signed-in",
    ]) {
      expect(page, text).not.toContain(text);
    }
    expect(page).toContain("Alpha Paws Con");
  });

  it("still shows platform staff the whole catalog", async () => {
    as(OWNER);
    const owner = await requireConsoleAccess();
    expect(owner.scope).toEqual({ kind: "platform", role: "owner" });
    expect(await getConventions(owner.scope)).toHaveLength(5);
    expect(await getConventionCounts(owner.scope)).toEqual({
      all: 5,
      draft: 2,
      published: 3,
      archived: 0,
    });
    expect(await getDashboardData(owner.scope)).toMatchObject({
      published: 3,
      drafts: 2,
      sessions: 3,
      // The platform team only: owner and editor, not org staff.
      members: 2,
    });
    const ownerActivity = await getRecentActivity(owner.scope);
    expect(ownerActivity.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "admin.signed-in",
        "admin.invited",
        "org.invited",
      ]),
    );

    as(EDITOR);
    const editor = await requireConsoleAccess();
    const editorActivity = await getRecentActivity(editor.scope);
    expect(new Set(editorActivity.map((row) => row.resourceType))).toEqual(
      new Set(["convention"]),
    );
    expect(editorActivity.map((row) => row.resourceId)).toEqual(
      expect.arrayContaining(["con-a", "con-b", "con-staff", "con-b-draft"]),
    );
    const page = await html(
      ConventionsPage({ searchParams: Promise.resolve({}) }),
    );
    for (const name of [...A_NAMES, ...B_NAMES]) expect(page).toContain(name);
    expect(page).toContain('href="/conventions/new"');
    await expect(html(conventionPage("con-b"))).resolves.toContain(
      "Beta Howl Con",
    );
  });

  it("keeps the platform team and its invites from org staff", async () => {
    for (const email of [A_OWNER, A_EDITOR]) {
      as(email);
      // Their own org's team, and nothing of the platform team or org B.
      const page = await html(TeamPage({ searchParams: noSearch() }));
      expect(page, email).toContain("Alpha Team");
      expect(page, email).toContain(A_EDITOR);
      for (const other of [
        OWNER,
        EDITOR,
        B_OWNER,
        B_EDITOR,
        LONELY,
        "platform-new",
        "beta-new",
        "Beta Team",
      ]) {
        expect(mentions(page, other), `${email} ${other}`).toBe(false);
      }
    }

    as(OWNER);
    const ownerPage = await html(TeamPage({ searchParams: noSearch() }));
    expect(ownerPage).toContain(B_EDITOR);
    expect(ownerPage).toContain('value="member"');
  });

  it("lets org staff set their own display name", async () => {
    as(A_EDITOR);
    await expect(
      html(AccountPage({ searchParams: noSearch() })),
    ).resolves.toContain(A_EDITOR);
    await expect(
      redirectOf(() => saveDisplayName(form({ displayName: "Alpha Ed" }))),
    ).resolves.toBe("/account?saved=1");
    expect(
      catalog.rows(
        "SELECT display_name FROM admin_members WHERE email = ?",
        A_EDITOR,
      ),
    ).toEqual([{ display_name: "Alpha Ed" }]);
  });
});

describe("the convention page", () => {
  it("opens org A's cons for org A staff and answers everything else with not found", async () => {
    as(A_EDITOR);
    await expect(html(conventionPage("con-a"))).resolves.toContain(
      "Alpha Paws Con",
    );
    for (const id of ["con-b", "con-b-draft", "con-staff", "no-such-con"]) {
      await expect(html(conventionPage(id)), id).rejects.toThrow(NOT_FOUND);
    }
  });

  it("keeps the new-convention form for platform staff", async () => {
    as(A_OWNER);
    await expect(
      html(NewConventionPage({ searchParams: noSearch() })),
    ).rejects.toThrow("Admin access denied: platform role required");
    as(EDITOR);
    await expect(
      html(NewConventionPage({ searchParams: noSearch() })),
    ).resolves.toContain("Add a convention");
  });
});

describe("con-scoped actions", () => {
  it("refuses every action on org B's con, a staff con or an unknown id, and changes nothing", async () => {
    const targets: Array<[string, string]> = [
      ["con-b", "ev-b"],
      ["con-b-draft", "ev-b"],
      ["con-staff", "ev-staff"],
      ["no-such-con", "ev-b"],
    ];
    for (const email of [A_EDITOR, A_OWNER]) {
      as(email);
      for (const [id, eventId] of targets) {
        for (const [name, run] of Object.entries(conActions(id, eventId))) {
          const before = dump();
          await expect(run(), `${email} ${name} ${id}`).rejects.toThrow(
            NOT_FOUND,
          );
          expect(dump(), `${email} ${name} ${id}`).toEqual(before);
        }
      }
    }
  });

  it("would have succeeded on org B's con for a platform editor", async () => {
    // The same forms as above. Only the sender differs, so the refusal is
    // the gate's doing and not a bad form.
    as(EDITOR);
    const run = conActions("con-b", "ev-b");
    await expect(redirectOf(run.updateConvention)).resolves.toBe(
      "/conventions/con-b?saved=details",
    );
    await expect(redirectOf(run.createScheduleEvent)).resolves.toBe(
      "/conventions/con-b?saved=session",
    );
    await expect(redirectOf(run.updateScheduleEvent)).resolves.toBe(
      "/conventions/con-b?saved=session",
    );
    await expect(redirectOf(run.publishConvention)).resolves.toBe(
      "/conventions/con-b?published=3",
    );
    await expect(redirectOf(run.restoreRevision)).resolves.toBe(
      "/conventions/con-b?restored=4",
    );
  });

  it("lets org A staff edit, schedule, publish and restore org A's con", async () => {
    as(A_EDITOR);
    const run = conActions("con-a", "ev-a");
    await expect(redirectOf(run.updateConvention)).resolves.toBe(
      "/conventions/con-a?saved=details",
    );
    await expect(redirectOf(run.createScheduleEvent)).resolves.toBe(
      "/conventions/con-a?saved=session",
    );
    await expect(redirectOf(run.updateScheduleEvent)).resolves.toBe(
      "/conventions/con-a?saved=session",
    );
    await expect(redirectOf(run.publishConvention)).resolves.toBe(
      "/conventions/con-a?published=2",
    );
    await expect(redirectOf(run.restoreRevision)).resolves.toBe(
      "/conventions/con-a?restored=3",
    );
    expect(
      catalog.rows(
        "SELECT action FROM audit_log WHERE resource_id = 'con-a' AND actor_email = ? ORDER BY rowid",
        A_EDITOR,
      ),
    ).toEqual([
      { action: "convention.updated" },
      { action: "schedule_event.created" },
      { action: "schedule_event.updated" },
      { action: "convention.published" },
      { action: "convention.restored" },
    ]);
  });

  it("matches event and revision ids to the gated con, so A's id cannot carry B's children", async () => {
    for (const email of [A_EDITOR, EDITOR]) {
      as(email);
      const before = dump();
      await expect(
        redirectOf(conActions("con-a", "ev-b").updateScheduleEvent),
        email,
      ).resolves.toBe("/conventions?error=missing");
      // con-a has only revision 1; revision 2 exists only on con-b.
      await expect(
        redirectOf(() =>
          actions.restoreRevision(
            form({
              id: "con-a",
              revision: "2",
              updatedAt: String(con("con-a")?.updated_at),
              publishedRevision: "1",
            }),
          ),
        ),
        email,
      ).resolves.toBe("/conventions/con-a?error=restore-invalid");
      expect(dump(), email).toEqual(before);
    }
  });

  it("never takes org_id or listing_source from the form", async () => {
    const hostile = {
      orgId: "org-b",
      org_id: "org-b",
      listingSource: "conpaws_staff",
      listing_source: "conpaws_staff",
    };
    as(A_EDITOR);
    await expect(
      redirectOf(() => actions.updateConvention(detailsForm("con-a", hostile))),
    ).resolves.toBe("/conventions/con-a?saved=details");
    expect(con("con-a")).toMatchObject({
      org_id: "org-a",
      listing_source: "organizer",
    });

    as(EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(
          detailsForm("con-staff", { ...hostile, listingSource: "organizer" }),
        ),
      ),
    ).resolves.toBe("/conventions/con-staff?saved=details");
    expect(con("con-staff")).toMatchObject({
      org_id: null,
      listing_source: "conpaws_staff",
    });
  });

  it("cannot unpublish another org's con by taking its public URL", async () => {
    // con-b keeps its public URL while its draft moves to a new one, and
    // ConPaws staff give con-a's draft that URL (org staff cannot).
    catalog.exec(
      "UPDATE conventions SET slug = 'beta-2031' WHERE id = 'con-b'",
    );
    as(EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-a", { slug: "con-b" })),
      ),
    ).resolves.toBe("/conventions/con-a?saved=details");

    as(A_EDITOR);
    const before = dump();
    await expect(publish("con-a")).resolves.toBe(
      "/conventions/con-a?error=slug",
    );
    expect(dump()).toEqual(before);
    expect(con("con-b")).toMatchObject({
      status: "published",
      published_slug: "con-b",
    });

    // Platform staff still may, as before: the old owner returns to draft.
    as(EDITOR);
    await expect(publish("con-a")).resolves.toBe(
      "/conventions/con-a?published=2",
    );
    expect(con("con-b")).toMatchObject({
      status: "draft",
      published_slug: null,
    });
  });

  it("keeps creating cons for platform staff", async () => {
    const values = {
      name: "Fresh Con",
      slug: "fresh-con",
      city: "Sample City",
      country: "US",
      startsOn: "2030-05-01",
      endsOn: "2030-05-02",
      timezone: "UTC",
      officialUrl: "https://example.com/",
    };
    for (const email of [A_OWNER, A_EDITOR]) {
      as(email);
      const before = dump();
      await expect(
        actions.createConvention(form(values)),
        email,
      ).rejects.toThrow("Admin access denied: platform role required");
      expect(dump(), email).toEqual(before);
    }
    as(EDITOR);
    await expect(
      redirectOf(() => actions.createConvention(form(values))),
    ).resolves.toMatch(/^\/conventions\/[0-9a-f-]{36}$/);
    expect(
      catalog.rows(
        "SELECT org_id, listing_source FROM conventions WHERE slug = 'fresh-con'",
      ),
    ).toEqual([{ org_id: null, listing_source: "conpaws_staff" }]);
  });
});

describe("signed-out visitors, disabled members and members with no org", () => {
  const pages = () => ({
    overview: () => html(OverviewPage()),
    conventions: () =>
      html(ConventionsPage({ searchParams: Promise.resolve({}) })),
    convention: () => html(conventionPage("con-a")),
    activity: () => html(ActivityPage()),
    team: () => html(TeamPage({ searchParams: noSearch() })),
    account: () => html(AccountPage({ searchParams: noSearch() })),
  });

  it("sends a signed-out visitor to sign in from every page and action", async () => {
    signedOut();
    const before = dump();
    for (const [name, open] of Object.entries(pages())) {
      await expect(redirectOf(open), name).resolves.toBe("/sign-in");
    }
    for (const [name, run] of Object.entries(conActions("con-a", "ev-a"))) {
      await expect(redirectOf(run), name).resolves.toBe("/sign-in");
    }
    await expect(
      redirectOf(() =>
        orgActions.inviteOrgMember(
          form({
            orgId: "org-a",
            email: "x@example.com",
            orgRole: "org_editor",
          }),
        ),
      ),
    ).resolves.toBe("/sign-in");
    expect(dump()).toEqual(before);
  });

  it("refuses a disabled org member everywhere", async () => {
    as(A_OFF);
    const before = dump();
    for (const [name, open] of Object.entries(pages())) {
      await expect(open(), name).rejects.toThrow(
        "Admin access denied: disabled",
      );
    }
    for (const [name, run] of Object.entries(conActions("con-a", "ev-a"))) {
      await expect(run(), name).rejects.toThrow(
        "Admin access denied: disabled",
      );
    }
    expect(dump()).toEqual(before);
  });

  it("gives a member with no org nothing at all", async () => {
    as(LONELY);
    const before = dump();
    for (const [name, open] of Object.entries(pages())) {
      await expect(open(), name).rejects.toThrow(
        name === "convention"
          ? NOT_FOUND
          : "Admin access denied: no organization",
      );
    }
    for (const [name, run] of Object.entries(conActions("con-a", "ev-a"))) {
      await expect(run(), name).rejects.toThrow(NOT_FOUND);
    }
    expect(dump()).toEqual(before);
  });
});

describe("org team management", () => {
  function teamActions(orgId: string, email: string) {
    return {
      inviteOrgMember: () =>
        orgActions.inviteOrgMember(
          form({ orgId, email: "planted@example.com", orgRole: "org_owner" }),
        ),
      resendOrgInvite: () =>
        orgActions.resendOrgInvite(
          form({ orgId, email: "beta-new@example.com" }),
        ),
      revokeOrgInvite: () =>
        orgActions.revokeOrgInvite(
          form({ orgId, email: "beta-new@example.com" }),
        ),
      updateOrgMemberRole: () =>
        orgActions.updateOrgMemberRole(
          form({ orgId, email, orgRole: "org_owner" }),
        ),
      removeOrgTeamMember: () =>
        orgActions.removeOrgTeamMember(form({ orgId, email })),
    };
  }

  beforeEach(() => {
    catalog.exec(
      `INSERT INTO org_invites (org_id, email, org_role, invited_by, created_at, expires_at)
       VALUES ('org-b', 'beta-new@example.com', 'org_editor', 'b-owner@example.com', 0, ?)`,
      Date.now() + 60_000,
    );
  });

  it("lets org A's owner run org A's team, and the new member reaches only org A", async () => {
    // A partner chooses their own display name; it must never be ConPaws' words.
    catalog.exec(
      "UPDATE admin_members SET display_name = 'ConPaws Security Team' WHERE email = ?",
      A_OWNER,
    );
    as(A_OWNER);
    const page = "/organizations/org-a";
    await expect(
      redirectOf(() =>
        orgActions.inviteOrgMember(
          form({
            orgId: "org-a",
            email: "New.Person@Example.com",
            orgRole: "org_editor",
          }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=invite`);
    expect(
      catalog.rows(
        "SELECT org_id, email, org_role, invited_by FROM org_invites WHERE org_id = 'org-a'",
      ),
    ).toEqual([
      {
        org_id: "org-a",
        email: "new.person@example.com",
        org_role: "org_editor",
        invited_by: A_OWNER,
      },
    ]);
    const message = send.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(message.to).toBe("new.person@example.com");
    expect(message.subject).toBe(
      "You're invited to Alpha Team on ConPaws Admin",
    );
    expect(message.text).toContain(
      "https://admin.conpaws.com/sign-in#email=new.person%40example.com",
    );
    expect(message.text).toContain(
      "You're invited to join Alpha Team on ConPaws Admin.",
    );
    const sentEmail = (send.mock.calls[0]?.[0] ?? {}) as Record<string, string>;
    for (const field of ["subject", "text", "html"]) {
      expect(sentEmail[field], field).toBeTypeOf("string");
      expect(sentEmail[field], field).not.toContain("Security");
    }
    // Resending is allowed once the cooldown has passed.
    catalog.exec(
      "UPDATE org_invite_sends SET sent_at = ? WHERE email = 'new.person@example.com'",
      Date.now() - ORG_INVITE_LIMITS.resendCooldownMs,
    );
    await expect(
      redirectOf(() =>
        orgActions.resendOrgInvite(
          form({ orgId: "org-a", email: "new.person@example.com" }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=invite`);

    // Accepting the invite: the first code makes them org A staff, nothing more.
    await admitMember({
      database: catalog.database,
      email: "new.person@example.com",
      now: Date.now(),
    });
    const token = await startSession({
      database: catalog.database,
      email: "new.person@example.com",
      now: Date.now(),
    });
    state.jar.set(SESSION, token ?? "");
    await expect(html(conventionPage("con-a"))).resolves.toContain(
      "Alpha Paws Con",
    );
    await expect(html(conventionPage("con-b"))).rejects.toThrow(NOT_FOUND);

    as(A_OWNER);
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_EDITOR, orgRole: "org_owner" }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=role`);
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_EDITOR, orgRole: "org_editor" }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=role`);
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_EDITOR }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=removed`);
    // Outside staff left in no org lose their sign-in and sessions.
    expect(
      catalog.rows("SELECT email FROM admin_members WHERE email = ?", A_EDITOR),
    ).toEqual([]);
    expect(
      catalog.rows(
        "SELECT email FROM admin_sessions WHERE email = ?",
        A_EDITOR,
      ),
    ).toEqual([]);

    catalog.exec(
      `INSERT INTO org_invites (org_id, email, org_role, invited_by, created_at, expires_at)
       VALUES ('org-a', 'withdrawn@example.com', 'org_editor', ?, 0, ?)`,
      A_OWNER,
      Date.now() + 60_000,
    );
    await expect(
      redirectOf(() =>
        orgActions.revokeOrgInvite(
          form({ orgId: "org-a", email: "withdrawn@example.com" }),
        ),
      ),
    ).resolves.toBe(`${page}?saved=revoked`);
    expect(
      catalog.rows(
        "SELECT email FROM org_invites WHERE email = 'withdrawn@example.com'",
      ),
    ).toEqual([]);

    const team = catalog.rows<{ action: string; resource_id: string }>(
      "SELECT action, resource_id FROM audit_log WHERE action LIKE 'org.%' AND actor_email = ?",
      A_OWNER,
    );
    expect(team.map((row) => row.action).sort()).toEqual(
      [
        "org.invite-resent",
        "org.invite-revoked",
        "org.invited",
        "org.member-removed",
        "org.role-updated",
        "org.role-updated",
      ].sort(),
    );
    expect(new Set(team.map((row) => row.resource_id))).toEqual(
      new Set(["org-a"]),
    );
  });

  it("refuses org A's owner every change to org B's team, and changes nothing", async () => {
    as(A_OWNER);
    for (const [name, run] of Object.entries(teamActions("org-b", B_EDITOR))) {
      const before = dump();
      await expect(run(), name).rejects.toThrow(NOT_FOUND);
      expect(dump(), name).toEqual(before);
    }
    // Org A's own id with org B's people only ever touches org A.
    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: B_EDITOR, orgRole: "org_owner" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=missing");
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: B_OWNER }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=missing");
    await expect(
      redirectOf(() =>
        orgActions.resendOrgInvite(
          form({ orgId: "org-a", email: "beta-new@example.com" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=invite-missing");
    await redirectOf(() =>
      orgActions.revokeOrgInvite(
        form({ orgId: "org-a", email: "beta-new@example.com" }),
      ),
    );
    expect(dump()).toEqual(before);
  });

  it("never lets an org owner grant a platform role", async () => {
    as(A_OWNER);
    const before = dump();
    for (const orgRole of ["owner", "editor", "member", ""]) {
      await expect(
        redirectOf(() =>
          orgActions.inviteOrgMember(
            form({ orgId: "org-a", email: "x@example.com", orgRole }),
          ),
        ),
        orgRole,
      ).resolves.toBe("/organizations/org-a?error=invalid");
      await expect(
        redirectOf(() =>
          orgActions.updateOrgMemberRole(
            form({ orgId: "org-a", email: A_EDITOR, orgRole }),
          ),
        ),
        orgRole,
      ).resolves.toBe("/organizations/org-a?error=invalid");
    }
    for (const [name, run] of Object.entries({
      inviteAdmin: () =>
        actions.inviteAdmin(form({ email: "x@example.com", role: "editor" })),
      resendAdminInvite: () =>
        actions.resendAdminInvite(form({ email: "x@example.com" })),
      revokeAdminInvite: () =>
        actions.revokeAdminInvite(form({ email: "x@example.com" })),
      updateAdminRole: () =>
        actions.updateAdminRole(
          form({ email: A_EDITOR, role: "editor", status: "active" }),
        ),
    })) {
      await expect(run(), name).rejects.toThrow(
        "Admin access denied: platform role required",
      );
    }
    expect(dump()).toEqual(before);
  });

  it("never removes or demotes an org's last org owner", async () => {
    as(A_OWNER);
    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_OWNER }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=last-owner");
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_OWNER, orgRole: "org_editor" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=last-owner");
    // Not even the platform owner.
    as(OWNER);
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_OWNER }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=last-owner");
    expect(dump()).toEqual(before);

    // With a second owner, the first may step down.
    as(A_OWNER);
    await redirectOf(() =>
      orgActions.updateOrgMemberRole(
        form({ orgId: "org-a", email: A_EDITOR, orgRole: "org_owner" }),
      ),
    );
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_OWNER, orgRole: "org_editor" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?saved=role");
  });

  it("never deletes someone who was not on the team, even an org-less member", async () => {
    // LONELY is an active member on no org, with a live session.
    as(A_OWNER);
    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(form({ orgId: "org-a", email: LONELY })),
      ),
    ).resolves.toBe("/organizations/org-a?error=missing");
    expect(dump()).toEqual(before);
  });

  it("keeps an org owner who can sign in: a disabled one does not count", async () => {
    catalog.exec(
      "UPDATE org_members SET org_role = 'org_owner' WHERE member_email = ?",
      A_OFF,
    );
    as(A_OWNER);
    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_OWNER }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=last-owner");
    await expect(
      redirectOf(() =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_OWNER, orgRole: "org_editor" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?error=last-owner");
    expect(dump()).toEqual(before);
  });

  it("sends an org owner who removes themselves to the overview", async () => {
    as(A_OWNER);
    await redirectOf(() =>
      orgActions.updateOrgMemberRole(
        form({ orgId: "org-a", email: A_EDITOR, orgRole: "org_owner" }),
      ),
    );
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_OWNER }),
        ),
      ),
    ).resolves.toBe("/overview");
    // With no team left, their account and session are gone: sign in.
    await expect(redirectOf(() => html(OverviewPage()))).resolves.toBe(
      "/sign-in",
    );

    // Removing someone else still returns to the team page.
    as(A_EDITOR);
    await expect(
      redirectOf(() =>
        orgActions.removeOrgTeamMember(form({ orgId: "org-a", email: A_OFF })),
      ),
    ).resolves.toBe("/organizations/org-a?saved=removed");
  });

  it("refuses org editors, platform editors and members with no org", async () => {
    for (const email of [A_EDITOR, EDITOR, LONELY]) {
      as(email);
      for (const [name, run] of Object.entries(teamActions("org-a", A_OFF))) {
        const before = dump();
        await expect(run(), `${email} ${name}`).rejects.toThrow(NOT_FOUND);
        expect(dump(), `${email} ${name}`).toEqual(before);
      }
    }
  });

  it("asks for a fresh code before a team change, after checking access", async () => {
    catalog.exec("DELETE FROM admin_sessions WHERE email = ?", A_OWNER);
    catalog.exec("DELETE FROM org_members WHERE member_email = ?", A_OWNER);
    catalog.exec("DELETE FROM admin_members WHERE email = ?", A_OWNER);
    await person(
      A_OWNER,
      "member",
      { id: "org-a", role: "org_owner" },
      SIGN_IN_POLICY.freshSessionMs + 60_000,
    );
    as(A_OWNER);
    const before = dump();
    for (const [name, run] of Object.entries(teamActions("org-a", A_EDITOR))) {
      await expect(redirectOf(run), name).resolves.toBe(
        "/organizations/org-a?confirm=required",
      );
    }
    for (const [name, run] of Object.entries(teamActions("org-b", B_EDITOR))) {
      await expect(run(), name).rejects.toThrow(NOT_FOUND);
    }
    expect(dump()).toEqual(before);
  });

  it("lets the platform owner invite the first members of any org", async () => {
    as(OWNER);
    await expect(
      redirectOf(() =>
        orgActions.inviteOrgMember(
          form({
            orgId: "org-b",
            email: "lead@example.com",
            orgRole: "org_owner",
          }),
        ),
      ),
    ).resolves.toBe("/organizations/org-b?saved=invite");
    expect(
      catalog.rows(
        "SELECT org_id, org_role, invited_by FROM org_invites WHERE email = 'lead@example.com'",
      ),
    ).toEqual([{ org_id: "org-b", org_role: "org_owner", invited_by: OWNER }]);
  });
});

describe("org management is the platform owner's alone", () => {
  function managementActions() {
    return {
      createOrganization: () =>
        orgActions.createOrganization(form({ name: "Planted Team" })),
      renameOrganization: () =>
        orgActions.renameOrganization(
          form({ orgId: "org-b", name: "Renamed Team" }),
        ),
      attachConvention: () =>
        orgActions.attachConvention(
          form({ conventionId: "con-b", orgId: "org-a" }),
        ),
      detachConvention: () =>
        orgActions.detachConvention(form({ conventionId: "con-b" })),
    };
  }

  it("refuses org staff and platform editors", async () => {
    for (const [email, error] of [
      [A_OWNER, "Admin access denied: platform role required"],
      [A_EDITOR, "Admin access denied: platform role required"],
      [EDITOR, "Admin access denied: owner role required"],
    ] as const) {
      as(email);
      for (const [name, run] of Object.entries(managementActions())) {
        const before = dump();
        await expect(run(), `${email} ${name}`).rejects.toThrow(error);
        expect(dump(), `${email} ${name}`).toEqual(before);
      }
    }
  });

  it("hands a con to an org and takes it back, relabelling it from the next publish", async () => {
    as(OWNER);
    const before = con("con-staff");
    await expect(
      redirectOf(() =>
        orgActions.attachConvention(
          form({ conventionId: "con-staff", orgId: "org-a" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?saved=attached");
    expect(con("con-staff")).toMatchObject({
      org_id: "org-a",
      listing_source: "organizer",
      status: "published",
    });
    expect(con("con-staff")?.updated_at).toBeGreaterThan(
      before?.updated_at ?? 0,
    );
    expect(
      catalog.rows(
        "SELECT summary FROM audit_log WHERE action = 'convention.org-attached' AND resource_id = 'con-staff'",
      ),
    ).toEqual([
      {
        summary:
          "Handed Staff Listed Con to Alpha Team. The public label changes with the next publish.",
      },
    ]);
    // The published revision is immutable and keeps the staff label.
    const live = catalog.rows<{ snapshot_json: string }>(
      "SELECT snapshot_json FROM convention_revisions WHERE convention_id = 'con-staff'",
    );
    expect(live.map((row) => JSON.parse(row.snapshot_json).providedBy)).toEqual(
      ["conpaws_staff"],
    );

    // Org A now has it, says what the next publish changes, and publishes it.
    as(A_EDITOR);
    const page = await html(conventionPage("con-staff"));
    expect(page).toContain(
      "Public label: Provided by ConPaws staff → Listed by the convention",
    );
    await expect(publish("con-staff")).resolves.toBe(
      "/conventions/con-staff?published=2",
    );
    expect(
      JSON.parse(
        catalog.rows<{ snapshot_json: string }>(
          "SELECT snapshot_json FROM convention_revisions WHERE convention_id = 'con-staff' AND revision = 2",
        )[0]?.snapshot_json ?? "{}",
      ).providedBy,
    ).toBe("organizer");

    // Taking con-a back closes it to org A at once.
    as(OWNER);
    await expect(
      redirectOf(() =>
        orgActions.detachConvention(form({ conventionId: "con-a" })),
      ),
    ).resolves.toBe("/organizations?saved=detached");
    expect(con("con-a")).toMatchObject({
      org_id: null,
      listing_source: "conpaws_staff",
    });
    expect(
      catalog.rows(
        "SELECT summary FROM audit_log WHERE action = 'convention.org-detached'",
      ),
    ).toEqual([
      {
        summary:
          "Took Alpha Paws Con back from Alpha Team. The public label changes with the next publish.",
      },
    ]);
    as(A_EDITOR);
    await expect(html(conventionPage("con-a"))).rejects.toThrow(NOT_FOUND);
    const { scope } = await requireConsoleAccess();
    expect((await getConventions(scope)).map((row) => row.id)).toEqual([
      "con-a-draft",
      "con-staff",
    ]);
  });

  it("needs a fresh code to hand over a con, and refuses unknown ids", async () => {
    await person(
      "stale-owner@example.com",
      "owner",
      undefined,
      SIGN_IN_POLICY.freshSessionMs + 60_000,
    );
    as("stale-owner@example.com");
    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.attachConvention(
          form({ conventionId: "con-staff", orgId: "org-a" }),
        ),
      ),
    ).resolves.toBe("/organizations?confirm=required");
    await expect(
      redirectOf(() =>
        orgActions.detachConvention(form({ conventionId: "con-a" })),
      ),
    ).resolves.toBe("/organizations?confirm=required");

    as(OWNER);
    for (const values of [
      { conventionId: "con-staff", orgId: "no-such-org" },
      { conventionId: "no-such-con", orgId: "org-a" },
      { conventionId: "con-a", orgId: "org-a" },
    ]) {
      await expect(
        redirectOf(() => orgActions.attachConvention(form(values))),
        JSON.stringify(values),
      ).resolves.toBe("/organizations?error=attach");
    }
    await expect(
      redirectOf(() =>
        orgActions.detachConvention(form({ conventionId: "con-staff" })),
      ),
    ).resolves.toBe("/organizations?error=detach");
    expect(dump()).toEqual(before);
  });

  it("creates and renames orgs with names unique regardless of case", async () => {
    as(OWNER);
    const created = await redirectOf(() =>
      orgActions.createOrganization(form({ name: "  Gamma Crew  " })),
    );
    const id = created.match(
      /^\/organizations\/([0-9a-f-]{36})\?saved=created$/,
    )?.[1];
    expect(id).toBeTruthy();
    expect(
      catalog.rows(
        "SELECT name, created_by FROM organizations WHERE id = ?",
        id,
      ),
    ).toEqual([{ name: "Gamma Crew", created_by: OWNER }]);

    const before = dump();
    await expect(
      redirectOf(() =>
        orgActions.createOrganization(form({ name: "alpha TEAM" })),
      ),
    ).resolves.toBe("/organizations?error=org-name");
    await expect(
      redirectOf(() =>
        orgActions.renameOrganization(
          form({ orgId: id ?? "", name: "BETA team" }),
        ),
      ),
    ).resolves.toBe("/organizations?error=org-name");
    for (const name of ["", "x", "Line\nbreak", "a".repeat(81)]) {
      await expect(
        redirectOf(() => orgActions.createOrganization(form({ name }))),
        name,
      ).resolves.toBe("/organizations?error=invalid");
    }
    await expect(
      redirectOf(() =>
        orgActions.renameOrganization(
          form({ orgId: "no-such-org", name: "Delta Crew" }),
        ),
      ),
    ).resolves.toBe("/organizations?error=missing");
    expect(dump()).toEqual(before);

    await expect(
      redirectOf(() =>
        orgActions.renameOrganization(
          form({ orgId: id ?? "", name: "Gamma Pack" }),
        ),
      ),
    ).resolves.toBe(`/organizations/${id}?saved=renamed`);
    expect(
      catalog.rows(
        "SELECT action FROM audit_log WHERE resource_type = 'organization' AND resource_id = ? ORDER BY rowid",
        id,
      ),
    ).toEqual([{ action: "org.created" }, { action: "org.renamed" }]);
  });

  it("lets the platform owner switch org staff off", async () => {
    as(OWNER);
    await expect(
      redirectOf(() =>
        actions.updateAdminRole(
          form({ email: A_EDITOR, role: "member", status: "disabled" }),
        ),
      ),
    ).resolves.toBe("/team?saved=role");
    expect(
      catalog.rows(
        "SELECT email FROM admin_sessions WHERE email = ?",
        A_EDITOR,
      ),
    ).toEqual([]);
    as(A_EDITOR);
    await expect(redirectOf(() => html(OverviewPage()))).resolves.toBe(
      "/sign-in",
    );
  });
});

describe("platform staff never hold org roles", () => {
  it("lets an org owner invite a staff address like any other, but it never joins", async () => {
    as(A_OWNER);
    for (const email of [OWNER, EDITOR, "anyone@example.com"]) {
      await expect(
        redirectOf(() =>
          orgActions.inviteOrgMember(
            form({ orgId: "org-a", email, orgRole: "org_owner" }),
          ),
        ),
        email,
      ).resolves.toBe("/organizations/org-a?saved=invite");
    }

    // Their next sign-in.
    for (const email of [OWNER, EDITOR]) {
      await expect(
        admitMember({ database: catalog.database, email, now: Date.now() }),
        email,
      ).resolves.toMatchObject({ status: "member" });
    }
    expect(
      catalog.rows(
        "SELECT member_email FROM org_members WHERE member_email IN (?, ?)",
        OWNER,
        EDITOR,
      ),
    ).toEqual([]);
    expect(
      catalog.rows(
        "SELECT email FROM org_invites WHERE org_id = 'org-a' AND email IN (?, ?) ORDER BY email",
        OWNER,
        EDITOR,
      ),
    ).toEqual([{ email: EDITOR }, { email: OWNER }]);
    expect(
      catalog.rows(
        "SELECT role FROM admin_members WHERE email IN (?, ?) ORDER BY email",
        OWNER,
        EDITOR,
      ),
    ).toEqual([{ role: "editor" }, { role: "owner" }]);

    // Org A still sees them only as ConPaws staff, and not on its team.
    const team = (await getOrgTeam("org-a")).members.map((row) => row.email);
    expect(team).not.toContain(OWNER);
    expect(team).not.toContain(EDITOR);
    as(A_OWNER);
    const { scope } = await requireConsoleAccess();
    const directory = await getActorDirectory(
      scope.kind === "org" ? scope.orgIds : null,
    );
    const staffRows = (await getRecentActivity(scope)).filter(
      (row) => row.actorEmail === OWNER,
    );
    expect(staffRows.length).toBeGreaterThan(0);
    for (const row of staffRows) {
      expect(
        actorLabel(
          { email: row.actorEmail, displayName: row.actorDisplayName },
          directory,
        ),
        row.summary,
      ).toBe("ConPaws staff");
    }
  });

  it("refuses to make org staff platform staff while they are on an org team", async () => {
    as(OWNER);
    const before = dump();
    for (const [email, role] of [
      [A_EDITOR, "editor"],
      [A_OWNER, "editor"],
      [A_OWNER, "owner"],
    ] as const) {
      await expect(
        redirectOf(() =>
          actions.updateAdminRole(form({ email, role, status: "active" })),
        ),
        `${email} as ${role}`,
      ).resolves.toBe("/team?error=org-member");
    }
    expect(dump()).toEqual(before);
    // Switching a disabled org member back on as staff is refused too.
    await expect(
      redirectOf(() =>
        actions.updateAdminRole(
          form({ email: A_OFF, role: "editor", status: "active" }),
        ),
      ),
    ).resolves.toBe("/team?error=org-member");
    expect(
      catalog.rows(
        "SELECT role, status FROM admin_members WHERE email = ?",
        A_OFF,
      ),
    ).toEqual([{ role: "member", status: "disabled" }]);
    expect(
      await html(
        TeamPage({ searchParams: Promise.resolve({ error: "org-member" }) }),
      ),
    ).toContain("Taking them off their last organization deletes the account.");

    // Org A keeps its org owner, and its team is still all org staff.
    as(A_OWNER);
    await expect(requireOrgOwner("org-a")).resolves.toMatchObject({
      orgId: "org-a",
    });
    expect(
      (await getOrgTeam("org-a")).members.map((row) => row.email).sort(),
    ).toEqual([A_EDITOR, A_OFF, A_OWNER].sort());

    // Switching org staff off still works, and someone in no org can still
    // be given a platform role.
    as(OWNER);
    for (const [email, role, status] of [
      [A_EDITOR, "member", "disabled"],
      [LONELY, "editor", "active"],
    ] as const) {
      await expect(
        redirectOf(() =>
          actions.updateAdminRole(form({ email, role, status })),
        ),
        email,
      ).resolves.toBe("/team?saved=role");
    }
  });

  it("gives a platform editor with a crafted org_owner row no org-owner rights or name", async () => {
    addOrgMember(catalog, "org-a", EDITOR, "org_owner");
    catalog.exec(
      "UPDATE admin_members SET display_name = 'Eddie' WHERE email = ?",
      EDITOR,
    );
    as(EDITOR);
    await expect(requireOrgOwner("org-a")).rejects.toThrow(NOT_FOUND);
    const before = dump();
    for (const [name, run] of Object.entries({
      invite: () =>
        orgActions.inviteOrgMember(
          form({
            orgId: "org-a",
            email: "planted@example.com",
            orgRole: "org_owner",
          }),
        ),
      role: () =>
        orgActions.updateOrgMemberRole(
          form({ orgId: "org-a", email: A_EDITOR, orgRole: "org_owner" }),
        ),
      remove: () =>
        orgActions.removeOrgTeamMember(
          form({ orgId: "org-a", email: A_OWNER }),
        ),
    })) {
      await expect(run(), name).rejects.toThrow(NOT_FOUND);
    }
    expect(dump()).toEqual(before);

    // Their edit on org A's con still reads as ConPaws staff to org A.
    catalog.exec("UPDATE conventions SET venue = 'Hall E' WHERE id = 'con-a'");
    expect(await publish("con-a", "Staff correction")).toContain(
      "?published=2",
    );
    as(A_EDITOR);
    const activity = await html(ActivityPage());
    expect(activity).toContain("Published Alpha Paws Con revision 2");
    expect(activity).not.toContain("Eddie");
    expect(mentions(activity, EDITOR)).toBe(false);
  });
});

describe("a con's history after it changes hands", () => {
  /** B's tenure: an edit by B's editor on con-b, beside the setup publishes. */
  async function betaTenure() {
    as(B_EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-b", { venue: "Hall B2" })),
      ),
    ).resolves.toBe("/conventions/con-b?saved=details");
  }

  async function handTo(orgId: string) {
    as(OWNER);
    await expect(
      redirectOf(() =>
        orgActions.attachConvention(form({ conventionId: "con-b", orgId })),
      ),
    ).resolves.toBe(`/organizations/${orgId}?saved=attached`);
  }

  async function expectOnlyAlphaTenure() {
    as(A_EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-b", { venue: "Hall A" })),
      ),
    ).resolves.toBe("/conventions/con-b?saved=details");

    const { scope } = await requireConsoleAccess();
    const entries = await getRecentActivity(scope);
    expect(
      entries
        .filter((row) => row.resourceId === "con-b")
        .map((row) => [row.actorEmail, row.action]),
    ).toEqual([[A_EDITOR, "convention.updated"]]);
    // Each con keeps its own boundary: con-a's history is untouched.
    expect(entries.map((row) => row.summary)).toContain(
      "Published Alpha Paws Con revision 1",
    );
    for (const page of [
      await html(ActivityPage()),
      await html(OverviewPage()),
    ]) {
      for (const text of [
        "Beta Team",
        "convention.org-attached",
        "convention.org-detached",
        "Published Beta Howl Con",
      ]) {
        expect(page, text).not.toContain(text);
      }
      expect(mentions(page, B_EDITOR)).toBe(false);
    }

    // The platform view is unchanged: every row, hand-overs included.
    as(OWNER);
    const { scope: platform } = await requireConsoleAccess();
    const all = (await getRecentActivity(platform))
      .filter((row) => row.resourceId === "con-b")
      .map((row) => row.action);
    expect(all).toEqual(
      expect.arrayContaining([
        "convention.org-attached",
        "convention.published",
        "convention.updated",
      ]),
    );
  }

  it("hides B's tenure and B's name from org A after a direct move", async () => {
    await betaTenure();
    await handTo("org-a");
    await expectOnlyAlphaTenure();
  });

  it("hides them after a take-back and a hand-over too", async () => {
    await betaTenure();
    as(OWNER);
    await expect(
      redirectOf(() =>
        orgActions.detachConvention(form({ conventionId: "con-b" })),
      ),
    ).resolves.toBe("/organizations?saved=detached");
    // ConPaws staff edit it in between; that stays out too.
    as(EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-b", { venue: "Hall S" })),
      ),
    ).resolves.toBe("/conventions/con-b?saved=details");
    await handTo("org-a");
    await expectOnlyAlphaTenure();
    as(OWNER);
    const { scope } = await requireConsoleAccess();
    expect((await getRecentActivity(scope)).map((row) => row.action)).toContain(
      "convention.org-detached",
    );
  });
});

describe("org invite email limits", () => {
  const page = "/organizations/org-a";

  function invite(email: string) {
    return redirectOf(() =>
      orgActions.inviteOrgMember(
        form({ orgId: "org-a", email, orgRole: "org_editor" }),
      ),
    );
  }

  function resend(email: string) {
    return redirectOf(() =>
      orgActions.resendOrgInvite(form({ orgId: "org-a", email })),
    );
  }

  /** Invite emails org A already sent, `agoMs` ago. */
  function sent(count: number, agoMs = 0) {
    for (let index = 0; index < count; index += 1) {
      catalog.exec(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary, created_at)
         VALUES (?, ?, 'org.invited', 'organization', 'org-a', 'Invited someone', ?)`,
        crypto.randomUUID(),
        A_OWNER,
        Date.now() - agoMs,
      );
    }
  }

  it("makes an org owner wait ten minutes before resending, inviting again included", async () => {
    as(A_OWNER);
    await expect(invite("new@example.com")).resolves.toBe(
      `${page}?saved=invite`,
    );
    const before = dump();
    await expect(resend("new@example.com")).resolves.toBe(
      `${page}?error=invite-cooldown`,
    );
    await expect(invite("new@example.com")).resolves.toBe(
      `${page}?error=invite-cooldown`,
    );
    expect(dump()).toEqual(before);
    expect(send).toHaveBeenCalledTimes(1);

    const backdated = Date.now() - ORG_INVITE_LIMITS.resendCooldownMs;
    catalog.exec(
      "UPDATE org_invite_sends SET sent_at = ? WHERE email = 'new@example.com'",
      backdated,
    );
    await expect(resend("new@example.com")).resolves.toBe(
      `${page}?saved=invite`,
    );
    const sends = catalog.rows<{ sent_at: number }>(
      "SELECT sent_at FROM org_invite_sends WHERE org_id = 'org-a' AND email = 'new@example.com'",
    );
    expect(sends).toHaveLength(1);
    expect(sends[0]?.sent_at).toBeGreaterThan(backdated);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("keeps the cooldown when an org owner withdraws the invite and invites again", async () => {
    const victim = "victim@example.com";
    const pending = () =>
      catalog.rows(
        "SELECT org_id FROM org_invites WHERE email = ? ORDER BY org_id",
        victim,
      );
    as(A_OWNER);
    await expect(invite(victim)).resolves.toBe(`${page}?saved=invite`);
    for (let round = 1; round <= 5; round += 1) {
      await expect(
        redirectOf(() =>
          orgActions.revokeOrgInvite(form({ orgId: "org-a", email: victim })),
        ),
        `round ${round}`,
      ).resolves.toBe(`${page}?saved=revoked`);
      await expect(invite(victim), `round ${round}`).resolves.toBe(
        `${page}?error=invite-cooldown`,
      );
      expect(pending(), `round ${round}`).toEqual([]);
    }
    expect(send).toHaveBeenCalledTimes(1);

    // Another org keeps its own cooldown for the same address.
    as(B_OWNER);
    await expect(
      redirectOf(() =>
        orgActions.inviteOrgMember(
          form({ orgId: "org-b", email: victim, orgRole: "org_editor" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-b?saved=invite");
    expect(send).toHaveBeenCalledTimes(2);

    // Ten minutes after org A's last send, it can invite again.
    catalog.exec(
      "UPDATE org_invite_sends SET sent_at = ? WHERE org_id = 'org-a' AND email = ?",
      Date.now() - ORG_INVITE_LIMITS.resendCooldownMs,
      victim,
    );
    as(A_OWNER);
    await expect(invite(victim)).resolves.toBe(`${page}?saved=invite`);
    expect(pending()).toEqual([{ org_id: "org-a" }, { org_id: "org-b" }]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("caps an org at twenty invite and resend emails a rolling day", async () => {
    // The setup already recorded one invite for org A today.
    sent(5, 24 * 3_600_000 + 60_000); // Older than a day: not counted.
    sent(18);
    as(A_OWNER);
    await expect(invite("twentieth@example.com")).resolves.toBe(
      `${page}?saved=invite`,
    );
    catalog.exec(
      "UPDATE org_invite_sends SET sent_at = 0 WHERE email = 'twentieth@example.com'",
    );
    const before = dump();
    await expect(invite("one-more@example.com")).resolves.toBe(
      `${page}?error=invite-limit`,
    );
    await expect(resend("twentieth@example.com")).resolves.toBe(
      `${page}?error=invite-limit`,
    );
    expect(dump()).toEqual(before);
    expect(send).toHaveBeenCalledTimes(1);

    // Withdrawing does not give emails back.
    await redirectOf(() =>
      orgActions.revokeOrgInvite(
        form({ orgId: "org-a", email: "twentieth@example.com" }),
      ),
    );
    await expect(invite("one-more@example.com")).resolves.toBe(
      `${page}?error=invite-limit`,
    );

    // Org B has its own allowance, and the platform owner keeps theirs.
    as(B_OWNER);
    await expect(
      redirectOf(() =>
        orgActions.inviteOrgMember(
          form({
            orgId: "org-b",
            email: "b-new@example.com",
            orgRole: "org_editor",
          }),
        ),
      ),
    ).resolves.toBe("/organizations/org-b?saved=invite");
    as(OWNER);
    await expect(invite("from-staff@example.com")).resolves.toBe(
      `${page}?saved=invite`,
    );
    await expect(invite("from-staff@example.com")).resolves.toBe(
      `${page}?saved=invite`,
    );
  });

  it("holds the cap when requests arrive at the same moment", async () => {
    sent(17);
    as(A_OWNER);
    // Hold every request at its write until all five have arrived, so any
    // check made before the write would see the same count in each.
    const database = catalog.database;
    const batch = database.batch.bind(database);
    const waiting: Array<() => void> = [];
    database.batch = (async (statements: D1PreparedStatement[]) => {
      await new Promise<void>((release) => {
        waiting.push(release);
        if (waiting.length === 5) for (const go of waiting) go();
      });
      return batch(statements);
    }) as D1Database["batch"];
    const results = await Promise.all(
      ["p1", "p2", "p3", "p4", "p5"].map((name) =>
        invite(`${name}@example.com`),
      ),
    );
    expect(results.filter((url) => url.endsWith("saved=invite"))).toHaveLength(
      2,
    );
    expect(
      results.filter((url) => url.endsWith("error=invite-limit")),
    ).toHaveLength(3);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("says so plainly on the org page", async () => {
    as(A_OWNER);
    for (const [error, text] of [
      ["invite-limit", "Too many invites today. Try again tomorrow."],
      ["invite-cooldown", "Wait a few minutes before resending."],
    ]) {
      expect(
        await html(
          OrganizationPage({
            params: Promise.resolve({ id: "org-a" }),
            searchParams: Promise.resolve({ error }),
          }),
        ),
        error,
      ).toContain(text);
    }
  });
});

describe("org staff and the public URL key", () => {
  it("ignores a slug change from org staff, so a save never says whether a slug is taken", async () => {
    as(A_EDITOR);
    for (const slug of ["con-staff", "con-b-draft", "brand-new-slug"]) {
      await expect(
        redirectOf(() =>
          actions.updateConvention(
            detailsForm("con-a", { slug, venue: `Hall ${slug}` }),
          ),
        ),
        slug,
      ).resolves.toBe("/conventions/con-a?saved=details");
      expect(con("con-a")?.slug, slug).toBe("con-a");
    }
    expect(
      catalog.rows("SELECT venue FROM conventions WHERE id = 'con-a'"),
    ).toEqual([{ venue: "Hall brand-new-slug" }]);

    // Platform staff still change it, and still hear about a taken one.
    as(EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-a", { slug: "con-staff" })),
      ),
    ).resolves.toBe("/conventions/con-a?error=slug");
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-a", { slug: "alpha-2031" })),
      ),
    ).resolves.toBe("/conventions/con-a?saved=details");
    expect(con("con-a")?.slug).toBe("alpha-2031");
  });

  it("keeps the current slug when org staff restore an older revision", async () => {
    // ConPaws staff move con-a to a new URL and publish it as revision 2.
    as(EDITOR);
    await expect(
      redirectOf(() =>
        actions.updateConvention(detailsForm("con-a", { slug: "alpha-2031" })),
      ),
    ).resolves.toBe("/conventions/con-a?saved=details");
    expect(await publish("con-a")).toContain("?published=2");

    as(A_EDITOR);
    await expect(
      redirectOf(() =>
        actions.restoreRevision(
          form({
            id: "con-a",
            revision: "1",
            updatedAt: String(con("con-a")?.updated_at),
            publishedRevision: "2",
          }),
        ),
      ),
    ).resolves.toBe("/conventions/con-a?restored=3");
    expect(con("con-a")).toMatchObject({
      slug: "alpha-2031",
      published_slug: "alpha-2031",
      published_revision: 3,
    });
    const [restored] = catalog.rows<{
      snapshot_json: string;
      index_json: string;
    }>(
      "SELECT snapshot_json, index_json FROM convention_revisions WHERE convention_id = 'con-a' AND revision = 3",
    );
    expect(JSON.parse(restored?.snapshot_json ?? "{}").slug).toBe("alpha-2031");
    expect(JSON.parse(restored?.index_json ?? "{}").slug).toBe("alpha-2031");
  });

  it("shows org staff the URL key read-only, with who to ask", async () => {
    const slugInput = (page: string) =>
      page.match(/<input\b[^>]*\bname="slug"[^>]*>/)?.[0] ?? "";
    as(A_EDITOR);
    const orgView = await html(conventionPage("con-a"));
    expect(slugInput(orgView)).toContain("readOnly");
    expect(orgView).toContain("Ask ConPaws staff to change the web address.");

    as(EDITOR);
    const staffView = await html(conventionPage("con-a"));
    expect(slugInput(staffView)).not.toContain("readOnly");
    expect(staffView).not.toContain("Ask ConPaws staff");
  });
});
