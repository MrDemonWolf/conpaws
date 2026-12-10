import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addConvention,
  addMember,
  addOrg,
  addOrgMember,
  allowMemberRole,
  createTestCatalog,
  type TestCatalog,
} from "../test/d1-sqlite";
import {
  createRequestState,
  type RequestState,
  redirectOf,
} from "../test/next-request";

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

import {
  getAdminGate,
  requireAdmin,
  requireConsoleAccess,
  requireConventionAccess,
  requireOrgOwner,
} from "./auth";
import { SIGN_IN_POLICY, startSession } from "./sign-in";

const SESSION = "__Host-conpaws_admin_session";
let catalog: TestCatalog;
let state: RequestState;

function setup(env: Record<string, unknown> = {}) {
  catalog = createTestCatalog();
  state = createRequestState();
  state.env = {
    CATALOG_DB: catalog.database,
    ADMIN_RUNTIME_ENV: "production",
    ...env,
  };
  request.current = state;
}

async function signedIn(
  email: string,
  role: "owner" | "editor" | "member" = "editor",
  verifiedAgoMs = 0,
) {
  addMember(catalog, email, role);
  const token = await startSession({
    database: catalog.database,
    email,
    now: Date.now() - verifiedAgoMs,
  });
  if (!token) throw new Error("expected a session");
  state.jar.set(SESSION, token);
  return token;
}

describe("the admin gate", () => {
  beforeEach(() => setup());

  it("asks a visitor without a session to sign in", async () => {
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
    state.jar.set(SESSION, "forged-or-stale");
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
  });

  it("lets a signed-in member through with their role", async () => {
    await signedIn("editor@example.com");
    await expect(getAdminGate()).resolves.toEqual({
      status: "authorized",
      session: {
        email: "editor@example.com",
        displayName: null,
        role: "editor",
        verifiedAt: expect.any(Number),
      },
    });
  });

  it("follows role changes on the next request", async () => {
    await signedIn("person@example.com", "editor");
    catalog.exec("UPDATE admin_members SET role = 'owner'");
    await expect(getAdminGate()).resolves.toMatchObject({
      session: { role: "owner" },
    });
  });

  it("refuses a disabled member even with a live session", async () => {
    await signedIn("off@example.com");
    catalog.exec("UPDATE admin_members SET status = 'disabled'");
    await expect(getAdminGate()).resolves.toEqual({
      status: "disabled",
      email: "off@example.com",
    });
  });

  it("refuses a role it does not grant, even with a live session", async () => {
    // A `member` row as the org-isolation migration (0010) allows it, left
    // behind by a rollback to this code.
    allowMemberRole(catalog);
    for (const role of ["owner", "editor"] as const) {
      await signedIn(`${role}@example.com`, role);
      await expect(getAdminGate(), role).resolves.toMatchObject({
        status: "authorized",
        session: { role },
      });
    }
    await signedIn("partner@example.com", "member");
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { role: "member", email: "partner@example.com" },
    });
  });

  it("ignores a session older than seven days", async () => {
    await signedIn(
      "member@example.com",
      "editor",
      SIGN_IN_POLICY.sessionLifetimeMs,
    );
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
  });

  it("does not accept the local cookie name in production", async () => {
    const token = await signedIn("member@example.com");
    state.jar.clear();
    state.jar.set("conpaws_admin_session", token);
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
  });

  it("reports an unreachable or unmigrated database as unavailable", async () => {
    setup({ CATALOG_DB: undefined });
    await expect(getAdminGate()).resolves.toEqual({ status: "unavailable" });

    setup();
    const token = await signedIn("member@example.com");
    catalog.sqlite.exec("DROP TABLE admin_sessions");
    state.jar.set(SESSION, token);
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    await expect(getAdminGate()).resolves.toEqual({ status: "unavailable" });
  });
});

describe("requireAdmin", () => {
  beforeEach(() => setup());

  it("sends a signed-out visitor to sign in", async () => {
    await expect(redirectOf(() => requireAdmin())).resolves.toBe("/sign-in");
  });

  it("refuses an editor where an owner is required", async () => {
    await signedIn("editor@example.com", "editor");
    await expect(requireAdmin("owner")).rejects.toThrow(
      "Admin access denied: owner role required",
    );
  });

  it("refuses a role it does not grant at every level", async () => {
    allowMemberRole(catalog);
    await signedIn("partner@example.com", "member");
    for (const minimum of ["editor", "owner"] as const) {
      await expect(requireAdmin(minimum), minimum).rejects.toThrow(
        "Admin access denied: platform role required",
      );
    }
    await signedIn("editor@example.com", "editor");
    await expect(requireAdmin()).resolves.toMatchObject({ role: "editor" });
  });

  it("asks an owner to confirm with a fresh code before team changes", async () => {
    await signedIn("owner@example.com", "owner", SIGN_IN_POLICY.freshSessionMs);
    await expect(requireAdmin("owner")).resolves.toMatchObject({
      email: "owner@example.com",
    });
    await expect(
      redirectOf(() => requireAdmin("owner", { confirmAt: "/team" })),
    ).resolves.toBe("/team?confirm=required");
  });

  it("refuses outside org staff, even an org owner, and a disabled member", async () => {
    addOrg(catalog, "org-a");
    await signedIn("partner@example.com", "member");
    addOrgMember(catalog, "org-a", "partner@example.com", "org_owner");
    await expect(requireAdmin()).rejects.toThrow(
      "Admin access denied: platform role required",
    );
    await expect(requireAdmin("owner")).rejects.toThrow(
      "Admin access denied: platform role required",
    );

    await signedIn("off@example.com", "owner");
    catalog.exec(
      "UPDATE admin_members SET status = 'disabled' WHERE email = 'off@example.com'",
    );
    await expect(requireAdmin()).rejects.toThrow(
      "Admin access denied: disabled",
    );
  });

  it("lets a freshly verified owner change the team", async () => {
    await signedIn("owner@example.com", "owner", 60_000);
    await expect(
      requireAdmin("owner", { confirmAt: "/team" }),
    ).resolves.toMatchObject({ email: "owner@example.com", role: "owner" });
  });
});

describe("the local development shortcut", () => {
  it("acts as the dev address and claims an ownerless local catalog once", async () => {
    setup({ ADMIN_RUNTIME_ENV: "local", ADMIN_DEV_EMAIL: " Dev@Example.com " });
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { email: "dev@example.com", role: "owner" },
    });
    await getAdminGate();
    expect(catalog.rows("SELECT email, role FROM admin_members")).toEqual([
      { email: "dev@example.com", role: "owner" },
    ]);
  });

  it("does not take over a local catalog that already has an owner", async () => {
    setup({ ADMIN_RUNTIME_ENV: "local", ADMIN_DEV_EMAIL: "dev@example.com" });
    addMember(catalog, "existing@example.com", "owner");
    await expect(getAdminGate()).resolves.toEqual({
      status: "not-provisioned",
      email: "dev@example.com",
    });
  });

  it("lets a local dev address in as org staff without promoting them", async () => {
    setup({ ADMIN_RUNTIME_ENV: "local", ADMIN_DEV_EMAIL: "dev@example.com" });
    allowMemberRole(catalog);
    addMember(catalog, "dev@example.com", "member");
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { email: "dev@example.com", role: "member" },
    });
    expect(catalog.rows("SELECT email, role FROM admin_members")).toEqual([
      { email: "dev@example.com", role: "member" },
    ]);
  });

  it("does nothing outside the local runtime", async () => {
    for (const runtime of ["production", undefined]) {
      setup({ ADMIN_RUNTIME_ENV: runtime, ADMIN_DEV_EMAIL: "dev@example.com" });
      await expect(getAdminGate(), String(runtime)).resolves.toEqual({
        status: "identity-required",
      });
      expect(catalog.rows("SELECT * FROM admin_members")).toEqual([]);
    }
  });
});

/**
 * Two partner orgs with a con each, plus a staff con with no org. Every gate
 * below runs its real D1 lookups; only the cookie and the Worker context are
 * stand-ins.
 */
describe("org isolation gates", () => {
  const tokens = new Map<string, string>();

  async function person(
    email: string,
    role: "owner" | "editor" | "member",
    org?: { id: string; role: "org_owner" | "org_editor" },
  ) {
    tokens.set(email, await signedIn(email, role));
    if (org) addOrgMember(catalog, org.id, email, org.role);
  }

  function as(email: string) {
    const token = tokens.get(email);
    if (!token) throw new Error(`no session for ${email}`);
    state.jar.set(SESSION, token);
  }

  beforeEach(async () => {
    setup();
    tokens.clear();
    addOrg(catalog, "org-a", "Con A Team");
    addOrg(catalog, "org-b", "Con B Team");
    addConvention(catalog, "con-a", { orgId: "org-a" });
    addConvention(catalog, "con-b", { orgId: "org-b" });
    addConvention(catalog, "con-staff");
    await person("owner@example.com", "owner");
    await person("editor@example.com", "editor");
    await person("a-owner@example.com", "member", {
      id: "org-a",
      role: "org_owner",
    });
    await person("a-editor@example.com", "member", {
      id: "org-a",
      role: "org_editor",
    });
    await person("b-editor@example.com", "member", {
      id: "org-b",
      role: "org_editor",
    });
    await person("lonely@example.com", "member");
    await person("a-off@example.com", "member", {
      id: "org-a",
      role: "org_editor",
    });
    catalog.exec(
      "UPDATE admin_members SET status = 'disabled' WHERE email = 'a-off@example.com'",
    );
    state.jar.clear();
  });

  describe("requireConventionAccess", () => {
    it("lets platform owners and editors act on every con", async () => {
      for (const email of ["owner@example.com", "editor@example.com"]) {
        as(email);
        for (const id of ["con-a", "con-b", "con-staff"]) {
          await expect(
            requireConventionAccess(id),
            `${email} ${id}`,
          ).resolves.toMatchObject({
            email,
            conventionId: id,
            via: "platform",
          });
        }
      }
    });

    it("lets org staff act only on their own org's cons", async () => {
      as("a-editor@example.com");
      await expect(requireConventionAccess("con-a")).resolves.toMatchObject({
        email: "a-editor@example.com",
        role: "member",
        conventionId: "con-a",
        orgId: "org-a",
        via: "org",
        orgRole: "org_editor",
      });
      as("a-owner@example.com");
      await expect(requireConventionAccess("con-a")).resolves.toMatchObject({
        via: "org",
        orgRole: "org_owner",
      });
      as("b-editor@example.com");
      await expect(requireConventionAccess("con-b")).resolves.toMatchObject({
        conventionId: "con-b",
      });
    });

    it("answers another org's con, a staff con and an unknown id the same way", async () => {
      for (const email of [
        "a-editor@example.com",
        "a-owner@example.com",
        "lonely@example.com",
      ]) {
        as(email);
        for (const id of ["con-b", "con-staff", "no-such-con", ""]) {
          await expect(
            requireConventionAccess(id),
            `${email} ${id}`,
          ).rejects.toThrow(NOT_FOUND);
        }
      }
      // Platform staff get the same answer for an id that does not exist.
      as("owner@example.com");
      await expect(requireConventionAccess("no-such-con")).rejects.toThrow(
        NOT_FOUND,
      );
    });

    it("refuses signed-out visitors and disabled members before any lookup", async () => {
      await expect(
        redirectOf(() => requireConventionAccess("con-a")),
      ).resolves.toBe("/sign-in");
      as("a-off@example.com");
      await expect(requireConventionAccess("con-a")).rejects.toThrow(
        "Admin access denied: disabled",
      );
    });

    it("reads org membership and con ownership at call time", async () => {
      as("a-editor@example.com");
      catalog.exec(
        "DELETE FROM org_members WHERE member_email = 'a-editor@example.com'",
      );
      await expect(requireConventionAccess("con-a")).rejects.toThrow(NOT_FOUND);

      as("b-editor@example.com");
      catalog.exec("UPDATE conventions SET org_id = NULL WHERE id = 'con-b'");
      await expect(requireConventionAccess("con-b")).rejects.toThrow(NOT_FOUND);
      catalog.exec(
        "UPDATE conventions SET org_id = 'org-b' WHERE id = 'con-a'",
      );
      await expect(requireConventionAccess("con-a")).resolves.toMatchObject({
        orgId: "org-b",
      });
    });

    it("never treats a platform editor's stray org row as an org role", async () => {
      addOrgMember(catalog, "org-a", "editor@example.com", "org_owner");
      as("editor@example.com");
      await expect(requireConventionAccess("con-a")).resolves.toMatchObject({
        via: "platform",
        orgRole: null,
      });
    });

    it("drops platform reach as soon as a platform editor becomes a member", async () => {
      as("editor@example.com");
      catalog.exec(
        "UPDATE admin_members SET role = 'member' WHERE email = 'editor@example.com'",
      );
      await expect(requireConventionAccess("con-a")).rejects.toThrow(NOT_FOUND);
    });
  });

  describe("requireConsoleAccess", () => {
    it("gives platform staff the whole catalog", async () => {
      for (const email of ["owner@example.com", "editor@example.com"]) {
        as(email);
        await expect(requireConsoleAccess(), email).resolves.toMatchObject({
          email,
          scope: { kind: "platform" },
        });
      }
    });

    it("gives org staff only their orgs, and marks the ones they own", async () => {
      as("a-owner@example.com");
      await expect(requireConsoleAccess()).resolves.toMatchObject({
        scope: { kind: "org", orgIds: ["org-a"], ownedOrgIds: ["org-a"] },
      });
      addOrgMember(catalog, "org-b", "a-editor@example.com", "org_owner");
      as("a-editor@example.com");
      await expect(requireConsoleAccess()).resolves.toMatchObject({
        scope: {
          kind: "org",
          orgIds: ["org-a", "org-b"],
          ownedOrgIds: ["org-b"],
        },
      });
    });

    it("refuses a member with no org, a disabled member and a signed-out visitor", async () => {
      as("lonely@example.com");
      await expect(requireConsoleAccess()).rejects.toThrow(
        "Admin access denied: no organization",
      );
      as("a-off@example.com");
      await expect(requireConsoleAccess()).rejects.toThrow(
        "Admin access denied: disabled",
      );
      state.jar.clear();
      await expect(redirectOf(() => requireConsoleAccess())).resolves.toBe(
        "/sign-in",
      );
    });
  });

  describe("requireOrgOwner", () => {
    it("lets the platform owner manage any org's team", async () => {
      as("owner@example.com");
      for (const id of ["org-a", "org-b"]) {
        await expect(requireOrgOwner(id), id).resolves.toMatchObject({
          orgId: id,
          via: "platform",
        });
      }
      await expect(requireOrgOwner("no-such-org")).rejects.toThrow(NOT_FOUND);
    });

    it("lets an org owner manage only their own org", async () => {
      as("a-owner@example.com");
      await expect(requireOrgOwner("org-a")).resolves.toMatchObject({
        email: "a-owner@example.com",
        orgId: "org-a",
        via: "org",
      });
      for (const id of ["org-b", "no-such-org", ""]) {
        await expect(requireOrgOwner(id), id).rejects.toThrow(NOT_FOUND);
      }
    });

    it("refuses platform editors, org editors and members with no org", async () => {
      for (const email of [
        "editor@example.com",
        "a-editor@example.com",
        "lonely@example.com",
      ]) {
        as(email);
        await expect(requireOrgOwner("org-a"), email).rejects.toThrow(
          NOT_FOUND,
        );
      }
    });

    it("gives a platform editor with a crafted org_owner row no org-owner rights", async () => {
      addOrgMember(catalog, "org-a", "editor@example.com", "org_owner");
      as("editor@example.com");
      await expect(requireOrgOwner("org-a")).rejects.toThrow(NOT_FOUND);
      await expect(
        requireOrgOwner("org-a", { confirmAt: "/team" }),
      ).rejects.toThrow(NOT_FOUND);
    });

    it("refuses signed-out visitors and disabled org owners", async () => {
      await expect(redirectOf(() => requireOrgOwner("org-a"))).resolves.toBe(
        "/sign-in",
      );
      catalog.exec(
        "UPDATE admin_members SET status = 'disabled' WHERE email = 'a-owner@example.com'",
      );
      as("a-owner@example.com");
      await expect(requireOrgOwner("org-a")).rejects.toThrow(
        "Admin access denied: disabled",
      );
    });

    it("asks for a fresh code before team changes, after checking access", async () => {
      tokens.set(
        "stale@example.com",
        await signedIn(
          "stale@example.com",
          "member",
          SIGN_IN_POLICY.freshSessionMs,
        ),
      );
      addOrgMember(catalog, "org-a", "stale@example.com", "org_owner");
      as("stale@example.com");
      await expect(requireOrgOwner("org-a")).resolves.toMatchObject({
        orgId: "org-a",
      });
      await expect(
        redirectOf(() => requireOrgOwner("org-a", { confirmAt: "/team" })),
      ).resolves.toBe("/team?confirm=required");
      // Someone without access learns nothing from the confirm step.
      await expect(
        requireOrgOwner("org-b", { confirmAt: "/team" }),
      ).rejects.toThrow(NOT_FOUND);

      as("a-owner@example.com");
      await expect(
        requireOrgOwner("org-a", { confirmAt: "/team" }),
      ).resolves.toMatchObject({ orgId: "org-a" });
    });
  });
});
