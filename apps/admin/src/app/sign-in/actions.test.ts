import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addInvite,
  addMember,
  addOrg,
  addOrgInvite,
  allowMemberRole,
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

vi.mock("next/headers", () => ({
  cookies: async () => request.current?.cookies,
  headers: async () => request.current?.headers,
}));
vi.mock("next/navigation", () => ({
  redirect: (destination: string) => {
    throw new Error(`NEXT_REDIRECT:${destination}`);
  },
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: async () => request.current?.context(),
}));

import { getAdminGate } from "../../lib/auth";
import { startSession } from "../../lib/sign-in";
import { saveDisplayName } from "../(console)/account/actions";
import {
  requestSignInCode,
  signOut,
  signOutEverywhere,
  verifySignInCode,
} from "./actions";

const SESSION = "__Host-conpaws_admin_session";
const ATTEMPT = "__Host-conpaws_admin_sign_in";

let catalog: TestCatalog;
let state: RequestState;
let send: ReturnType<typeof vi.fn>;
let limit: ReturnType<typeof vi.fn>;

function setup(env: Record<string, unknown> = {}) {
  catalog = createTestCatalog();
  state = createRequestState();
  send = vi.fn(async () => ({ messageId: "m" }));
  limit = vi.fn(async () => ({ success: true }));
  state.env = {
    CATALOG_DB: catalog.database,
    ADMIN_RUNTIME_ENV: "production",
    ADMIN_AUTH_SECRET: "k".repeat(64),
    ADMIN_EMAIL_FROM: "no-reply@conpaws.com",
    ADMIN_EMAIL: { send },
    ADMIN_SIGN_IN_LIMITER: { limit },
    ...env,
  };
  request.current = state;
}

/** The code from the last email sent, as the person would read it. */
function lastCode() {
  const message = send.mock.calls.at(-1)?.[0] as { text: string } | undefined;
  const match = message?.text.match(/\b(\d{4})-(\d{4})\b/);
  if (!match) throw new Error("No code was emailed.");
  return `${match[1]}-${match[2]}`;
}

async function askForCode(email: string, extra: Record<string, string> = {}) {
  const destination = await redirectOf(() =>
    requestSignInCode(form({ email, ...extra })),
  );
  await state.settle();
  return destination;
}

describe("asking for a code", () => {
  beforeEach(() => setup());

  it("looks exactly the same for a member and a stranger", async () => {
    addMember(catalog, "member@example.com");
    const forMember = await askForCode("Member@Example.com");
    const memberCookie = state.writes.get(ATTEMPT);

    state.jar.clear();
    // Same length as the member's address: the cookie carries what was typed.
    const forStranger = await askForCode("nobody@example.com");
    const strangerCookie = state.writes.get(ATTEMPT);

    expect(forMember).toBe("/sign-in/code");
    expect(forStranger).toBe(forMember);
    expect(strangerCookie?.options).toEqual(memberCookie?.options);
    expect(strangerCookie?.value).toHaveLength(memberCookie?.value.length ?? 0);
    // Only the member was emailed, and only after the response.
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toMatchObject({
      to: "member@example.com",
      from: { name: "ConPaws Admin", email: "no-reply@conpaws.com" },
      replyTo: "support@conpaws.com",
    });
  });

  it("looks exactly the same for an org invitee, a stranger and a member", async () => {
    addMember(catalog, "member1@example.com");
    addOrg(catalog, "org-a");
    addOrgInvite(catalog, "org-a", "invite1@example.com", {
      expiresAt: Date.now() + 60_000,
    });
    const seen = [];
    // Same lengths: the cookie carries what was typed.
    for (const email of [
      "invite1@example.com",
      "nobody1@example.com",
      "member1@example.com",
    ]) {
      state.jar.clear();
      state.writes.clear();
      const destination = await askForCode(email);
      const cookie = state.writes.get(ATTEMPT);
      seen.push({
        destination,
        options: cookie?.options,
        length: cookie?.value.length,
        writes: [...state.writes.keys()],
      });
    }
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    expect(seen[0]?.destination).toBe("/sign-in/code");
    // Only the invitee and the member were emailed, after the response.
    expect(send.mock.calls.map(([message]) => message.to)).toEqual([
      "invite1@example.com",
      "member1@example.com",
    ]);
  });

  it("sets a strict browser-bound attempt cookie", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com");
    expect(state.writes.get(ATTEMPT)?.options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 1800,
    });
  });

  it("rejects a malformed address before doing anything", async () => {
    await expect(askForCode("not-an-email")).resolves.toBe(
      "/sign-in?error=email",
    );
    expect(limit).not.toHaveBeenCalled();
    expect(state.writes.size).toBe(0);
  });

  it("stops at the network limit without touching the database", async () => {
    addMember(catalog, "member@example.com");
    limit.mockResolvedValue({ success: false });
    await expect(askForCode("member@example.com")).resolves.toBe(
      "/sign-in?error=rate",
    );
    expect(limit).toHaveBeenCalledWith({ key: "request:203.0.113.7" });
    expect(send).not.toHaveBeenCalled();
    expect(catalog.rows("SELECT * FROM admin_sign_in_codes")).toEqual([]);
  });

  it("keeps the way back to the Team page when confirming fails", async () => {
    addMember(catalog, "owner@example.com", "owner");
    limit.mockResolvedValue({ success: false });
    await expect(
      askForCode("owner@example.com", { next: "/team" }),
    ).resolves.toBe("/sign-in?error=rate&next=%2Fteam");
    await expect(
      askForCode("owner@example.com", { next: "/team", resend: "1" }),
    ).resolves.toBe("/sign-in/code?error=rate");
  });

  it("still sends an owner's confirm code when strangers used up the address", async () => {
    addMember(catalog, "owner@example.com", "owner");
    const token = await startSession({
      database: catalog.database,
      email: "owner@example.com",
      now: Date.now() - 3 * 60 * 60 * 1000,
    });
    // Fifty requests from fifty other networks use up the address for today.
    for (let index = 0; index < 50; index += 1) {
      state.jar.clear();
      state.headers.set("cf-connecting-ip", `198.51.100.${index}`);
      await askForCode("owner@example.com");
    }
    const sentToStrangers = send.mock.calls.length;
    state.jar.clear();
    state.headers.set("cf-connecting-ip", "203.0.113.7");
    await askForCode("owner@example.com");
    expect(send.mock.calls.length).toBe(sentToStrangers);

    // Signed in as the owner, the confirm request goes through.
    state.jar.clear();
    state.jar.set(SESSION, token ?? "");
    await askForCode("owner@example.com", { next: "/team" });
    expect(send.mock.calls.length).toBe(sentToStrangers + 1);
  });

  it("fails closed in production without the code key", async () => {
    setup({ ADMIN_AUTH_SECRET: undefined });
    await expect(askForCode("member@example.com")).resolves.toBe(
      "/sign-in?error=unavailable",
    );
  });

  it("logs a failed send without the address or the code", async () => {
    addMember(catalog, "member@example.com");
    const error = Object.assign(new Error("nope"), {
      code: "E_SENDER_DOMAIN_NOT_AVAILABLE",
    });
    send.mockRejectedValue(error);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await askForCode("member@example.com");
    const output = JSON.stringify([...logged.mock.calls, ...info.mock.calls]);
    expect(output).toContain("E_SENDER_DOMAIN_NOT_AVAILABLE");
    expect(output).not.toContain("member@example.com");
    expect(output).not.toMatch(/\d{4}-\d{4}/);
    logged.mockRestore();
    info.mockRestore();
  });
});

describe("entering the code", () => {
  beforeEach(() => setup());

  it("creates the first owner only after a valid emailed code", async () => {
    await askForCode("First@Example.com");
    const code = lastCode();
    expect(catalog.rows("SELECT * FROM admin_members")).toEqual([]);
    expect(
      await redirectOf(() => verifySignInCode(form({ code: "invalid" }))),
    ).toBe("/sign-in/code?error=format");
    expect(catalog.rows("SELECT * FROM admin_setup")).toEqual([]);
    expect(await redirectOf(() => verifySignInCode(form({ code })))).toBe(
      "/account?setup=1",
    );
    expect(await getAdminGate()).toMatchObject({
      status: "authorized",
      session: { email: "first@example.com", role: "owner" },
    });
    expect(catalog.rows("SELECT action FROM audit_log")).toEqual([
      { action: "admin.setup-completed" },
      { action: "admin.signed-in" },
    ]);
  });

  it("signs a member in with a secure seven-day session", async () => {
    addMember(catalog, "member@example.com", "owner");
    await askForCode("member@example.com");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/account?setup=1");

    const session = state.writes.get(SESSION);
    expect(session?.options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
    expect(state.jar.has(ATTEMPT)).toBe(false);
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { email: "member@example.com", role: "owner" },
    });
  });

  it("returns to a same-site page and ignores anywhere else", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com", {
      next: "/conventions?status=draft",
    });
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/account?setup=1&next=%2Fconventions%3Fstatus%3Ddraft");
    await expect(
      redirectOf(() =>
        saveDisplayName(
          form({
            displayName: "  River  ",
            setup: "1",
            next: "/conventions?status=draft",
          }),
        ),
      ),
    ).resolves.toBe("/conventions?status=draft");
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { displayName: "River" },
    });
    await askForCode("member@example.com", {
      next: "/conventions?status=draft",
    });
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/conventions?status=draft");

    for (const next of [
      "//evil.example",
      "https://evil.example",
      "/\\evil",
      "/.//evil.example",
      "/..//evil.example",
      "/a/..//evil.example",
      "/%2e//evil.example",
    ]) {
      setup();
      addMember(catalog, "member@example.com");
      await askForCode("member@example.com", { next });
      await expect(
        redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
        next,
      ).resolves.toBe("/account?setup=1");
    }
  });

  it("turns an invite into a membership on first sign-in", async () => {
    catalog.exec("INSERT INTO admin_setup (id, completed_at) VALUES (1, 0)");
    addInvite(catalog, "new@example.com", {
      role: "editor",
      expiresAt: Date.now() + 60_000,
    });
    await askForCode("new@example.com");
    await redirectOf(() => verifySignInCode(form({ code: lastCode() })));
    expect(
      catalog.rows("SELECT email, role, status FROM admin_members"),
    ).toEqual([{ email: "new@example.com", role: "editor", status: "active" }]);
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
    });
  });

  it("signs an org invitee in as a member of that org only", async () => {
    addMember(catalog, "owner@example.com", "owner");
    addOrg(catalog, "org-a");
    addOrgInvite(catalog, "org-a", "partner@example.com", {
      orgRole: "org_owner",
      expiresAt: Date.now() + 60_000,
    });
    await askForCode("partner@example.com");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/account?setup=1");
    expect(
      catalog.rows(
        "SELECT email, role, status, created_by FROM admin_members WHERE email = 'partner@example.com'",
      ),
    ).toEqual([
      {
        email: "partner@example.com",
        role: "member",
        status: "active",
        created_by: "owner@example.com",
      },
    ]);
    expect(
      catalog.rows("SELECT org_id, member_email, org_role FROM org_members"),
    ).toEqual([
      {
        org_id: "org-a",
        member_email: "partner@example.com",
        org_role: "org_owner",
      },
    ]);
    expect(catalog.rows("SELECT * FROM org_invites")).toEqual([]);
    await expect(getAdminGate()).resolves.toMatchObject({
      status: "authorized",
      session: { email: "partner@example.com", role: "member" },
    });
  });

  it("answers a stranger's attempt exactly like a member's wrong code", async () => {
    addMember(catalog, "member@example.com");
    const outcomes = [];
    for (const email of ["member@example.com", "nobody@example.com"]) {
      state.jar.clear();
      await askForCode(email);
      const tries = [];
      for (let index = 0; index < 6; index += 1) {
        tries.push(
          await redirectOf(() => verifySignInCode(form({ code: "0000-0000" }))),
        );
      }
      outcomes.push(tries);
    }
    // Wrong, used up, or never sent: every try reads the same.
    expect(outcomes[0]).toEqual(Array(6).fill("/sign-in/code?error=code"));
    expect(outcomes[1]).toEqual(outcomes[0]);
  });

  it("explains a wrong code and keeps the attempt", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com");
    const wrong = lastCode().replace(/^\d/, (digit) =>
      String((Number(digit) + 1) % 10),
    );
    await expect(
      redirectOf(() => verifySignInCode(form({ code: wrong }))),
    ).resolves.toBe("/sign-in/code?error=code");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: "12" }))),
    ).resolves.toBe("/sign-in/code?error=format");
    expect(state.jar.has(ATTEMPT)).toBe(true);
    expect(state.jar.has(SESSION)).toBe(false);
  });

  it("needs the browser that asked for the code", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com");
    const code = lastCode();
    state.jar.clear();
    await expect(
      redirectOf(() => verifySignInCode(form({ code }))),
    ).resolves.toBe("/sign-in?error=expired");
  });

  it("refuses an address whose access was turned off after the code was sent", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com");
    catalog.exec("UPDATE admin_members SET status = 'disabled'");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/sign-in?error=disabled");
    expect(state.jar.has(SESSION)).toBe(false);
  });

  it("starts no session for a role it does not grant", async () => {
    allowMemberRole(catalog);
    addMember(catalog, "partner@example.com", "editor");
    await askForCode("partner@example.com");
    catalog.exec("UPDATE admin_members SET role = 'member'");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/sign-in?error=denied");
    expect(state.jar.has(SESSION)).toBe(false);
    expect(catalog.rows("SELECT * FROM admin_sessions")).toEqual([]);
  });

  it("refuses an invite withdrawn after the code was sent", async () => {
    catalog.exec("INSERT INTO admin_setup (id, completed_at) VALUES (1, 0)");
    addInvite(catalog, "new@example.com", { expiresAt: Date.now() + 60_000 });
    await askForCode("new@example.com");
    catalog.exec("DELETE FROM admin_invites");
    await expect(
      redirectOf(() => verifySignInCode(form({ code: lastCode() }))),
    ).resolves.toBe("/sign-in?error=denied");
    expect(catalog.rows("SELECT * FROM admin_members")).toEqual([]);
  });

  it("keeps the same attempt for a resend to the same address", async () => {
    addMember(catalog, "member@example.com");
    await askForCode("member@example.com");
    const first = state.jar.get(ATTEMPT);
    const code = lastCode();
    await expect(
      askForCode("member@example.com", { resend: "1" }),
    ).resolves.toBe("/sign-in/code?resent=1");
    expect(state.jar.get(ATTEMPT)).toBe(first);
    // The resend was inside the cooldown, so the first code still works.
    expect(send).toHaveBeenCalledOnce();
    await expect(
      redirectOf(() => verifySignInCode(form({ code }))),
    ).resolves.toBe("/account?setup=1");
  });
});

describe("signing out", () => {
  beforeEach(() => setup());

  async function signIn(email: string) {
    await askForCode(email);
    await redirectOf(() => verifySignInCode(form({ code: lastCode() })));
    return state.jar.get(SESSION) as string;
  }

  it("ends this browser's session", async () => {
    addMember(catalog, "member@example.com");
    await signIn("member@example.com");
    await expect(redirectOf(() => signOut())).resolves.toBe(
      "/sign-in?signed-out=1",
    );
    expect(state.writes.get(SESSION)?.options).toMatchObject({
      maxAge: 0,
      secure: true,
      path: "/",
    });
    expect(catalog.rows("SELECT * FROM admin_sessions")).toEqual([]);
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
  });

  it("says so when the session could not be ended on the server", async () => {
    addMember(catalog, "member@example.com");
    await signIn("member@example.com");
    catalog.sqlite.exec("DROP TABLE admin_sessions");
    await expect(redirectOf(() => signOut())).resolves.toBe(
      "/sign-in?error=sign-out",
    );
    expect(state.jar.has(SESSION)).toBe(false);
  });

  it("never claims other devices were signed out when that failed", async () => {
    addMember(catalog, "member@example.com");
    await signIn("member@example.com");
    catalog.sqlite.exec("DROP TABLE admin_sessions");
    await expect(redirectOf(() => signOutEverywhere())).resolves.toBe(
      "/sign-in?error=sign-out-all",
    );
    expect(state.jar.has(SESSION)).toBe(false);

    // Without a live session there is nothing to prove, so only this browser.
    setup();
    await expect(redirectOf(() => signOutEverywhere())).resolves.toBe(
      "/sign-in?signed-out=1",
    );
  });

  it.each([
    [signOut, "/sign-in?error=sign-out"],
    [signOutEverywhere, "/sign-in?error=sign-out-all"],
  ] as const)(
    "reports failed revocation if the database binding is unavailable",
    async (action, destination) => {
      addMember(catalog, "member@example.com");
      await signIn("member@example.com");
      delete state.env.CATALOG_DB;
      await expect(redirectOf(action)).resolves.toBe(destination);
      expect(state.jar.has(SESSION)).toBe(false);
    },
  );

  it("ends every session for the address", async () => {
    addMember(catalog, "member@example.com");
    const first = await signIn("member@example.com");
    // A second device signs in a minute later.
    state.jar.clear();
    vi.setSystemTime(Date.now() + 61_000);
    await signIn("member@example.com");
    vi.useRealTimers();
    expect(catalog.rows("SELECT * FROM admin_sessions")).toHaveLength(2);
    await expect(redirectOf(() => signOutEverywhere())).resolves.toBe(
      "/sign-in?signed-out=all",
    );
    expect(catalog.rows("SELECT * FROM admin_sessions")).toEqual([]);
    state.jar.set(SESSION, first);
    await expect(getAdminGate()).resolves.toEqual({
      status: "identity-required",
    });
  });
});

describe("local development", () => {
  it("prints the code instead of relying on email, and only locally", async () => {
    setup({
      ADMIN_RUNTIME_ENV: "local",
      ADMIN_AUTH_SECRET: undefined,
      ADMIN_EMAIL: undefined,
    });
    addMember(catalog, "member@example.com");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await askForCode("member@example.com");
    const printed = String(info.mock.calls[0]?.[0] ?? "");
    expect(printed).toMatch(/\[local only\].*\d{4}-\d{4}/);
    info.mockRestore();

    const code = printed.match(/\d{4}-\d{4}/)?.[0] ?? "";
    await expect(
      redirectOf(() => verifySignInCode(form({ code }))),
    ).resolves.toBe("/account?setup=1");
    // Plain-HTTP localhost gets cookies without the Secure-only prefix.
    expect(state.jar.has("conpaws_admin_session")).toBe(true);
    expect(state.writes.get("conpaws_admin_session")?.options).toMatchObject({
      secure: false,
    });
  });
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

describe("saving a display name", () => {
  beforeEach(() => setup());

  it("requires an active session and only updates the signed-in account", async () => {
    addMember(catalog, "member@example.com");
    addMember(catalog, "other@example.com");
    await expect(
      redirectOf(() => saveDisplayName(form({ displayName: "Someone" }))),
    ).resolves.toBe("/sign-in");

    const token = await startSession({
      database: catalog.database,
      email: "member@example.com",
      now: Date.now(),
    });
    state.jar.set(SESSION, token as string);
    await expect(
      redirectOf(() =>
        saveDisplayName(form({ displayName: " ", setup: "1", next: "/team" })),
      ),
    ).resolves.toBe("/account?error=name&setup=1&next=%2Fteam");
    await expect(
      redirectOf(() =>
        saveDisplayName(
          form({
            displayName: "North Star",
            email: "other@example.com",
            next: "//outside.example",
          }),
        ),
      ),
    ).resolves.toBe("/account?saved=1");
    expect(
      catalog.rows(
        "SELECT email, display_name FROM admin_members ORDER BY email",
      ),
    ).toEqual([
      { email: "member@example.com", display_name: "North Star" },
      { email: "other@example.com", display_name: null },
    ]);
    expect(
      catalog.rows(
        "SELECT actor_email FROM audit_log WHERE action = 'admin.display-name-changed'",
      ),
    ).toEqual([{ actor_email: "member@example.com" }]);

    catalog.exec(
      "UPDATE admin_members SET status = 'disabled' WHERE email = 'member@example.com'",
    );
    await expect(
      saveDisplayName(form({ displayName: "Blocked" })),
    ).rejects.toThrow("Admin access denied: disabled");
  });
});
