/**
 * The org screens (#160): the platform owner's Organizations list and org
 * page, the org team on /team and /organizations/<id>, the con page's
 * Organization panel, how actors are shown to partners, and the shell's nav
 * and badge.
 *
 * As in org-isolation.test.ts, only the request is a stand-in (cookies, the
 * Worker context, Next's redirect/notFound). The gates, queries and pages
 * run for real on the D1 stand-in.
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addMember,
  addOrg,
  addOrgInvite,
  addOrgMember,
  createTestCatalog,
  type TestCatalog,
} from "../../../test/d1-sqlite";
import {
  createRequestState,
  form,
  type RequestState,
  redirectOf,
} from "../../../test/next-request";

const request = vi.hoisted(() => ({ current: null as RequestState | null }));
const pathname = vi.hoisted(() => ({ current: "/conventions" }));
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
  usePathname: () => pathname.current,
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => request.current?.context(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import {
  ConsoleShell,
  consoleNavLinks,
} from "../../../components/console-shell";
import { consoleAccount } from "../../../lib/orgs";
import { SIGN_IN_POLICY, startSession } from "../../../lib/sign-in";
import * as actions from "../actions";
import ActivityPage from "../activity/page";
import ConventionWorkspacePage from "../conventions/[id]/page";
import ConsoleLayout from "../layout";
import OverviewPage from "../overview/page";
import TeamPage from "../team/page";
import OrganizationPage from "./[id]/page";
import * as orgActions from "./actions";
import OrganizationsPage from "./page";

const SESSION = "__Host-conpaws_admin_session";
const OWNER = "owner@example.com";
const EDITOR = "editor@example.com";
const A_OWNER = "a-owner@example.com";
const A_EDITOR = "a-editor@example.com";
const B_OWNER = "b-owner@example.com";
const LONELY = "lonely@example.com";

let catalog: TestCatalog;
let state: RequestState;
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

function con(id: string) {
  return catalog.rows<{ updated_at: number; published_revision: number }>(
    "SELECT updated_at, published_revision FROM conventions WHERE id = ?",
    id,
  )[0];
}

async function publish(id: string) {
  return redirectOf(() =>
    actions.publishConvention(
      form({
        id,
        updatedAt: String(con(id)?.updated_at),
        publishedRevision: String(con(id)?.published_revision ?? 0),
        summary: "Published for attendees",
      }),
    ),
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

function orgPage(id: string, search: Record<string, string> = {}) {
  return OrganizationPage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve(search),
  });
}

function conventionPage(id: string) {
  return ConventionWorkspacePage({
    params: Promise.resolve({ id }),
    searchParams: noSearch(),
  });
}

beforeEach(async () => {
  catalog = createTestCatalog();
  state = createRequestState();
  state.env = {
    CATALOG_DB: catalog.database,
    ADMIN_RUNTIME_ENV: "production",
    ADMIN_PUBLIC_URL: "https://admin.conpaws.com",
    ADMIN_EMAIL_FROM: "no-reply@conpaws.com",
    ADMIN_EMAIL: { send: vi.fn(async () => ({ messageId: "m" })) },
    CATALOG_API: {
      purge: async () => ({ success: true, errors: [] }),
    },
  };
  request.current = state;
  pathname.current = "/conventions";
  tokens.clear();

  addOrg(catalog, "org-a", "Alpha Team");
  addOrg(catalog, "org-b", "Beta Team");
  await person(OWNER, "owner");
  await person(EDITOR, "editor");
  await person(A_OWNER, "member", { id: "org-a", role: "org_owner" });
  await person(A_EDITOR, "member", { id: "org-a", role: "org_editor" });
  await person(B_OWNER, "member", { id: "org-b", role: "org_owner" });
  await person(LONELY, "member");

  addCon("con-a", "Alpha Paws Con", "org-a");
  addCon("con-b", "Beta Howl Con", "org-b");
  addCon("con-staff", "Staff Listed Con", null);
  as(OWNER);
  for (const id of ["con-a", "con-b", "con-staff"]) {
    expect(await publish(id)).toContain("?published=1");
  }
  // Invited by the platform owner: org staff must not learn who sent it.
  addOrgInvite(catalog, "org-a", "alpha-new@example.com", {
    expiresAt: Date.now() + 60_000,
    invitedBy: OWNER,
  });
  addOrgInvite(catalog, "org-b", "beta-new@example.com", {
    expiresAt: Date.now() + 60_000,
    invitedBy: OWNER,
  });
  state.jar.clear();
});

describe("the Organizations list", () => {
  it("shows the platform owner every org with its team, invites and cons", async () => {
    as(OWNER);
    const page = await html(OrganizationsPage({ searchParams: noSearch() }));
    expect(page).toContain("Alpha Team");
    expect(page).toContain("Beta Team");
    expect(page).toContain('href="/organizations/org-a"');
    expect(page).toContain("2 members");
    expect(page).toContain("1 pending invite");
    expect(page).toContain("Alpha Paws Con");
    expect(page).not.toContain("Staff Listed Con");
    expect(page).toContain("Create an organization");
    expect(page).toContain('name="name"');
  });

  it("explains a refused hand-over and asks a stale owner for a code", async () => {
    await person(
      "stale-owner@example.com",
      "owner",
      undefined,
      SIGN_IN_POLICY.freshSessionMs + 60_000,
    );
    as("stale-owner@example.com");
    const page = await html(
      OrganizationsPage({
        searchParams: Promise.resolve({ confirm: "required" }),
      }),
    );
    expect(page).toContain("Confirm it&#x27;s you first");
    expect(page).toContain('name="next" value="/organizations"');

    as(OWNER);
    for (const [key, text] of [
      ["org-name", "Another organization already has that name."],
      ["attach", "That convention wasn&#x27;t handed over."],
      ["saved", "Convention taken back."],
    ]) {
      const search = key === "saved" ? { saved: "detached" } : { error: key };
      const shown = await html(
        OrganizationsPage({ searchParams: Promise.resolve(search) }),
      );
      expect(shown, key).toContain(text);
    }
    // A fresh owner is not asked for a code.
    expect(
      await html(OrganizationsPage({ searchParams: noSearch() })),
    ).not.toContain("Email me a code");
  });

  it("is the platform owner's alone", async () => {
    for (const [email, error] of [
      [EDITOR, "Admin access denied: owner role required"],
      [A_OWNER, "Admin access denied: platform role required"],
      [A_EDITOR, "Admin access denied: platform role required"],
      [LONELY, "Admin access denied: platform role required"],
    ] as const) {
      as(email);
      await expect(
        html(OrganizationsPage({ searchParams: noSearch() })),
        email,
      ).rejects.toThrow(error);
    }
    state.jar.clear();
    await expect(
      redirectOf(() => html(OrganizationsPage({ searchParams: noSearch() }))),
    ).resolves.toBe("/sign-in");
  });
});

describe("an organization's page", () => {
  it("gives the platform owner rename, hand-over, take-back and the team", async () => {
    as(OWNER);
    const page = await html(orgPage("org-a"));
    expect(page).toContain("Alpha Team");
    // Hand over: every con not already with org A.
    const handOver = page
      .split('<select name="conventionId"')[1]
      ?.split("</select>")[0];
    expect(handOver).toContain("Staff Listed Con");
    expect(handOver).toContain(
      "Beta Howl Con (Mar 1, 2030), with another organization",
    );
    expect(handOver).not.toContain("Alpha Paws Con");
    expect(page).toContain("“Provided by ConPaws staff” to “");
    expect(page).toContain('Take back<span class="sr-only"> Alpha Paws Con');
    expect(page).toContain("Save name");
    // Team management, with the pending invite and its link.
    expect(page).toContain("Send invite");
    expect(page).toContain("alpha-new@example.com");
    expect(page).toContain("Copy link");
    expect(page).not.toContain("beta-new@example.com");
  });

  it("lets org A's owner manage org A's team and nothing else", async () => {
    as(A_OWNER);
    const page = await html(orgPage("org-a"));
    expect(page).toContain("Your organization");
    expect(page).toContain("Send invite");
    expect(page).toContain('name="orgRole"');
    expect(page).toContain(`Remove<span class="sr-only"> ${A_EDITOR}`);
    expect(page).toContain("alpha-new@example.com");
    expect(page).toContain("Alpha Paws Con");
    // No platform controls, and nothing about org B or the platform team.
    for (const text of ["Save name", "Hand over", "Take back"]) {
      expect(page, text).not.toContain(text);
    }
    for (const text of [
      OWNER,
      EDITOR,
      B_OWNER,
      LONELY,
      "Beta",
      "Staff Listed Con",
      "Invited by",
    ]) {
      expect(mentions(page, text), text).toBe(false);
    }
  });

  it("shows org A's editor a read-only team", async () => {
    as(A_EDITOR);
    const page = await html(orgPage("org-a"));
    expect(page).toContain(A_OWNER);
    expect(page).toContain("Org owner");
    expect(page).toContain("Need someone added or removed?");
    for (const text of [
      "<form",
      "Send invite",
      "alpha-new@example.com",
      "Email me a code",
    ]) {
      expect(page, text).not.toContain(text);
    }

    const team = await html(TeamPage({ searchParams: noSearch() }));
    expect(team).toContain("Alpha Team");
    expect(team).toContain(A_OWNER);
    expect(team).not.toContain("<form");
  });

  it("answers another org, an unknown org and platform editors with not found", async () => {
    for (const [email, id] of [
      [A_OWNER, "org-b"],
      [A_EDITOR, "org-b"],
      [A_OWNER, "no-such-org"],
      [OWNER, "no-such-org"],
      [EDITOR, "org-a"],
    ] as const) {
      as(email);
      await expect(html(orgPage(id)), `${email} ${id}`).rejects.toThrow(
        NOT_FOUND,
      );
    }
    as(LONELY);
    await expect(html(orgPage("org-a"))).rejects.toThrow(
      "Admin access denied: no organization",
    );
    state.jar.clear();
    await expect(redirectOf(() => html(orgPage("org-a")))).resolves.toBe(
      "/sign-in",
    );
  });

  it("asks a stale org owner for a code that returns to the same page", async () => {
    catalog.exec("DELETE FROM admin_sessions WHERE email = ?", A_OWNER);
    const token = await startSession({
      database: catalog.database,
      email: A_OWNER,
      now: Date.now() - SIGN_IN_POLICY.freshSessionMs - 60_000,
    });
    state.jar.set(SESSION, token ?? "");
    const page = await html(orgPage("org-a", { confirm: "required" }));
    expect(page).toContain("Confirm it&#x27;s you first");
    expect(page).toContain("Email me a code");
    expect(page).toContain('name="next" value="/organizations/org-a"');
    expect(page).toContain(`name="email" value="${A_OWNER}"`);

    const team = await html(TeamPage({ searchParams: noSearch() }));
    expect(team).toContain('name="next" value="/team"');
  });

  it("shows each team result plainly", async () => {
    as(A_OWNER);
    for (const [search, text] of [
      [{ saved: "invite" }, "They join this team the next time they sign in"],
      [{ saved: "removed" }, "Removed from this team."],
      [
        { error: "last-owner" },
        "This team needs at least one org owner who can sign in.",
      ],
      [{ error: "member" }, "That person is already on this team."],
    ] as const) {
      expect(await html(orgPage("org-a", search)), text).toContain(text);
    }
  });
});

describe("the con page's Organization panel", () => {
  it("lets the platform owner hand a staff con to an org, then take it back", async () => {
    as(OWNER);
    const staff = await html(conventionPage("con-staff"));
    expect(staff).toContain("Maintained by ConPaws staff");
    expect(staff).toContain("Public label: “Provided by ConPaws staff”.");
    const choices = staff
      .split('<select name="orgId"')[1]
      ?.split("</select>")[0];
    expect(choices).toContain("Alpha Team");
    expect(choices).toContain("Beta Team");
    expect(staff).toContain("Hand over");

    await expect(
      redirectOf(() =>
        orgActions.attachConvention(
          form({ conventionId: "con-staff", orgId: "org-a" }),
        ),
      ),
    ).resolves.toBe("/organizations/org-a?saved=attached");
    const handed = await html(conventionPage("con-staff"));
    expect(handed).toContain("Maintained by Alpha Team");
    expect(handed).toContain(
      "Public label: “Provided by ConPaws staff” until the next publish, then “Listed by the convention”.",
    );
    expect(handed).toContain("Take back from Alpha Team");
    expect(handed).toContain('href="/organizations/org-a"');
  });

  it("is read-only for platform editors and org staff", async () => {
    as(EDITOR);
    const editorView = await html(conventionPage("con-b"));
    expect(editorView).toContain("Maintained by Beta Team");
    expect(editorView).toContain("Public label: “Listed by the convention”.");
    for (const text of ["Hand over", "Take back", 'name="orgId"']) {
      expect(editorView, text).not.toContain(text);
    }
    expect(await html(conventionPage("con-staff"))).not.toContain("Hand over");

    as(A_EDITOR);
    const orgView = await html(conventionPage("con-a"));
    expect(orgView).toContain("Maintained by Alpha Team");
    for (const text of ["Hand over", "Take back", "Manage Alpha Team"]) {
      expect(orgView, text).not.toContain(text);
    }
  });
});

describe("who did what, as partners see it", () => {
  it("names their own team and shows anyone else as ConPaws staff or a previous maintainer", async () => {
    // Org A's editor publishes; a removed member's old edit stays in history.
    as(A_EDITOR);
    catalog.exec("UPDATE conventions SET venue = 'Hall A' WHERE id = 'con-a'");
    expect(await publish("con-a")).toContain("?published=2");
    catalog.exec(
      `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
       VALUES ('gone', 'gone@example.com', 'convention.updated', 'convention', 'con-a', 'Fixed the dates')`,
    );

    const conPage = await html(conventionPage("con-a"));
    const history = conPage.split("Revision history")[1] ?? "";
    expect(history).toContain(A_EDITOR);
    expect(history).toContain("ConPaws staff");
    expect(mentions(history, OWNER)).toBe(false);

    for (const page of [
      await html(ActivityPage()),
      await html(OverviewPage()),
    ]) {
      expect(page).toContain(A_EDITOR);
      expect(page).toContain("ConPaws staff");
      expect(mentions(page, OWNER)).toBe(false);
    }
    const activity = await html(ActivityPage());
    expect(activity).toContain("Previous maintainer");
    expect(activity).not.toContain("gone@example.com");

    // Platform staff still see every actor.
    as(EDITOR);
    const staffView = await html(ActivityPage());
    expect(staffView).toContain(OWNER);
    expect(staffView).toContain("gone@example.com");
    expect(await html(conventionPage("con-a"))).toContain(OWNER);
  });
});

describe("the console shell", () => {
  async function shell(path: string) {
    pathname.current = path;
    return html(ConsoleLayout({ children: <p>page body</p> }));
  }

  /** The nav links marked as the current page (sidebar and tab bar). */
  function current(page: string) {
    return [...page.matchAll(/<a aria-current="page"[^>]*href="([^"]+)"/g)].map(
      (match) => match[1],
    );
  }

  function navigation(page: string) {
    return Array.from(
      page.matchAll(/<nav aria-label="Main navigation"[^>]*>.*?<\/nav>/gs),
      ([nav]) =>
        Array.from(nav.matchAll(/href="([^"]+)"/g), ([, href]) => href),
    );
  }

  it("gives the platform owner the Organizations screen", async () => {
    as(OWNER);
    const page = await shell("/organizations/org-a");
    const links = [
      "/conventions",
      "/overview",
      "/organizations",
      "/team",
      "/activity",
    ];
    expect(navigation(page)).toEqual([links, links]);
    expect(page).toContain('aria-label="Account: Account, Owner"');
    expect(current(page)).toEqual(["/organizations", "/organizations"]);
  });

  it("shows org staff their org role and org name, and only what they can use", async () => {
    as(A_OWNER);
    const page = await shell("/organizations/org-a");
    expect(page).toContain(
      'aria-label="Account: Account, Org owner · Alpha Team"',
    );
    expect(page).not.toContain('href="/organizations"');
    const links = ["/conventions", "/overview", "/team", "/activity"];
    expect(navigation(page)).toEqual([links, links]);
    expect(page).toContain('href="/account"');
    // Their org's team page counts as Team.
    expect(current(page)).toEqual(["/team", "/team"]);

    as(EDITOR);
    const editor = await shell("/conventions");
    expect(editor).toContain('aria-label="Account: Account, Editor"');
    expect(editor).not.toContain('href="/organizations"');
  });

  it("tells a member in no org they are not on a team, without the console", async () => {
    as(LONELY);
    const page = await shell("/overview");
    expect(page).toContain("You&#x27;re not on a convention team");
    expect(page).not.toContain("page body");
    expect(page).not.toContain("Main navigation");
  });
});

describe("console account and nav", () => {
  const alpha = {
    orgId: "org-a",
    orgName: "Alpha Team",
    orgRole: "org_owner",
  } as const;
  const beta = {
    orgId: "org-b",
    orgName: "Beta Team",
    orgRole: "org_editor",
  } as const;

  it("describes each kind of person", () => {
    expect(consoleAccount("owner", [])).toEqual({
      kind: "platform",
      badge: "Owner",
      orgs: [],
      manageOrganizations: true,
    });
    expect(consoleAccount("editor", [alpha])).toMatchObject({
      badge: "Editor",
      orgs: [],
      manageOrganizations: false,
    });
    expect(consoleAccount("member", [alpha])).toEqual({
      kind: "org",
      badge: "Org owner · Alpha Team",
      orgs: [{ name: "Alpha Team", role: "Org owner" }],
      manageOrganizations: false,
    });
    expect(consoleAccount("member", [alpha, beta])).toMatchObject({
      badge: "Org staff · 2 organizations",
      orgs: [
        { name: "Alpha Team", role: "Org owner" },
        { name: "Beta Team", role: "Org editor" },
      ],
    });
    expect(consoleAccount("member", [])).toBeNull();
    expect(consoleAccount("admin", [alpha])).toBeNull();
  });

  it("lists the Organizations screen for the platform owner only", () => {
    const hrefs = (role: string) =>
      consoleNavLinks(consoleAccount(role, [alpha]) ?? (null as never)).map(
        (link) => link.href,
      );
    expect(hrefs("owner")).toEqual([
      "/conventions",
      "/overview",
      "/organizations",
      "/team",
      "/activity",
    ]);
    for (const role of ["editor", "member"]) {
      expect(hrefs(role), role).toEqual([
        "/conventions",
        "/overview",
        "/team",
        "/activity",
      ]);
    }
  });

  it("renders the badge as written, with each org in the menu", () => {
    pathname.current = "/team";
    const account = consoleAccount("member", [alpha, beta]);
    if (!account) throw new Error("expected an account");
    const page = renderToStaticMarkup(
      <ConsoleShell
        session={{
          email: A_OWNER,
          displayName: "Alpha Lead",
          role: "member",
          verifiedAt: 0,
        }}
        account={account}
      >
        <p>body</p>
      </ConsoleShell>,
    );
    expect(page).toContain("Org staff · 2 organizations");
    expect(page).toContain("Alpha Team · Org owner");
    expect(page).toContain("Beta Team · Org editor");
  });
});
