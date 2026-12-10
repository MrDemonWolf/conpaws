import { beforeEach, describe, expect, it } from "vitest";
import {
  addMember,
  addOrg,
  addOrgInvite,
  addOrgMember,
  createTestCatalog,
  type TestCatalog,
} from "../test/d1-sqlite";
import { removeOrgMember } from "./orgs";
import { issueSignInCode, startSession } from "./sign-in";

const T0 = Date.UTC(2026, 11, 9, 12);
const HOUR = 3_600_000;

let catalog: TestCatalog;

function remove(orgId: string, email: string) {
  return removeOrgMember(catalog.database, {
    orgId,
    email,
    actorEmail: "a-owner@example.com",
    now: T0,
  });
}

async function session(email: string) {
  return startSession({ database: catalog.database, email, now: T0 });
}

function codeFor(email: string, now = T0) {
  return issueSignInCode({
    database: catalog.database,
    secret: "s".repeat(64),
    attemptId: `attempt-${now}`,
    email,
    requester: "network",
    now,
    deliver: async () => true,
  });
}

describe("removing someone from an org", () => {
  beforeEach(() => {
    catalog = createTestCatalog();
    addOrg(catalog, "org-a");
    addOrg(catalog, "org-b");
    addMember(catalog, "a-owner@example.com", "member");
    addOrgMember(catalog, "org-a", "a-owner@example.com", "org_owner");
  });

  it("ends a member's access entirely when it was their last org", async () => {
    addMember(catalog, "partner@example.com", "member");
    addOrgMember(catalog, "org-a", "partner@example.com");
    await session("partner@example.com");
    catalog.exec(
      "INSERT INTO admin_sign_in_codes (id, attempt_id, email, code_hash, created_at, expires_at) VALUES ('c', 'a', 'partner@example.com', 'h', ?, ?)",
      T0,
      T0 + HOUR,
    );

    await expect(remove("org-a", "partner@example.com")).resolves.toBe(true);
    expect(
      catalog.rows(
        "SELECT * FROM admin_members WHERE email = 'partner@example.com'",
      ),
    ).toEqual([]);
    expect(
      catalog.rows(
        "SELECT * FROM admin_sessions WHERE email = 'partner@example.com'",
      ),
    ).toEqual([]);
    expect(catalog.rows("SELECT consumed_at FROM admin_sign_in_codes")).toEqual(
      [{ consumed_at: T0 }],
    );
    expect(
      catalog.rows(
        "SELECT actor_email, action, resource_type, resource_id FROM audit_log WHERE action LIKE 'org.%'",
      ),
    ).toEqual([
      {
        actor_email: "a-owner@example.com",
        action: "org.member-removed",
        resource_type: "organization",
        resource_id: "org-a",
      },
    ]);
    await expect(codeFor("partner@example.com", T0 + HOUR)).resolves.toBe(
      "ineligible",
    );
  });

  it("keeps a member who is still in another org", async () => {
    addMember(catalog, "partner@example.com", "member");
    addOrgMember(catalog, "org-a", "partner@example.com");
    addOrgMember(catalog, "org-b", "partner@example.com");
    await session("partner@example.com");

    await expect(remove("org-a", "partner@example.com")).resolves.toBe(true);
    expect(
      catalog.rows(
        "SELECT org_id FROM org_members WHERE member_email = 'partner@example.com'",
      ),
    ).toEqual([{ org_id: "org-b" }]);
    expect(
      catalog.rows(
        "SELECT email FROM admin_sessions WHERE email = 'partner@example.com'",
      ),
    ).toHaveLength(1);
  });

  it("never removes an org's last org owner", async () => {
    await expect(remove("org-a", "a-owner@example.com")).resolves.toBe(false);
    expect(catalog.rows("SELECT member_email FROM org_members")).toEqual([
      { member_email: "a-owner@example.com" },
    ]);
    expect(catalog.rows("SELECT * FROM audit_log")).toEqual([]);

    addMember(catalog, "second@example.com", "member");
    addOrgMember(catalog, "org-a", "second@example.com", "org_owner");
    await expect(remove("org-a", "a-owner@example.com")).resolves.toBe(true);
    expect(catalog.rows("SELECT member_email FROM org_members")).toEqual([
      { member_email: "second@example.com" },
    ]);
  });

  it("keeps platform staff and disabled members on the platform team", async () => {
    addMember(catalog, "editor@example.com", "editor");
    addOrgMember(catalog, "org-a", "editor@example.com");
    addMember(catalog, "off@example.com", "member", "disabled");
    addOrgMember(catalog, "org-a", "off@example.com");

    await expect(remove("org-a", "editor@example.com")).resolves.toBe(true);
    await expect(remove("org-a", "off@example.com")).resolves.toBe(true);
    expect(
      catalog.rows(
        "SELECT email, role, status FROM admin_members WHERE email != 'a-owner@example.com' ORDER BY email",
      ),
    ).toEqual([
      { email: "editor@example.com", role: "editor", status: "active" },
      // Still blocked: a later org invite must not undo the disable.
      { email: "off@example.com", role: "member", status: "disabled" },
    ]);
    addOrgInvite(catalog, "org-b", "off@example.com", {
      expiresAt: T0 + HOUR,
    });
    await expect(codeFor("off@example.com")).resolves.toBe("ineligible");
  });

  it("changes nothing for someone who is not in the org", async () => {
    addOrgInvite(catalog, "org-a", "invitee@example.com", {
      expiresAt: T0 + HOUR,
    });
    await expect(codeFor("invitee@example.com")).resolves.toBe("sent");
    await expect(remove("org-a", "invitee@example.com")).resolves.toBe(false);
    await expect(remove("org-b", "a-owner@example.com")).resolves.toBe(false);
    expect(catalog.rows("SELECT * FROM audit_log")).toEqual([]);
    expect(
      catalog.rows(
        "SELECT consumed_at FROM admin_sign_in_codes WHERE email = 'invitee@example.com'",
      ),
    ).toEqual([{ consumed_at: null }]);
    expect(catalog.rows("SELECT org_id FROM org_invites")).toEqual([
      { org_id: "org-a" },
    ]);
  });
});
