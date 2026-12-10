import type { Route } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { type AdminBindings, getAdminContext, getCatalogDatabase } from "./db";
import {
  type CatalogScope,
  findConventionOrgRole,
  findOrgRole,
  getOrgMemberships,
  type OrgRole,
} from "./orgs";
import {
  type AdminRole,
  isAdminRole,
  isFreshSession,
  readSession,
} from "./sign-in";
import { sessionCookieName } from "./sign-in-cookies";

export type { CatalogScope, OrgRole } from "./orgs";
export type { AdminRole } from "./sign-in";

/** The catalog-wide roles. `member` is not one: it has no platform rights. */
export type PlatformRole = Exclude<AdminRole, "member">;

/** An allowlist, so a role this code does not know is never platform staff. */
export function isPlatformRole(role: AdminRole): role is PlatformRole {
  return role === "owner" || role === "editor";
}

export interface AdminSession {
  email: string;
  displayName: string | null;
  role: AdminRole;
  /** When this browser last entered a code; gates team changes. */
  verifiedAt: number;
}

export type AdminGate =
  | { status: "authorized"; session: AdminSession }
  | { status: "identity-required" }
  | { status: "not-provisioned"; email: string }
  | { status: "disabled"; email: string }
  | { status: "unavailable" };

/**
 * Local development only. The address in an ignored `.dev.vars` file acts
 * without a code and, on a local catalog that has no owner yet, becomes its
 * owner once. Production always binds ADMIN_RUNTIME_ENV=production and never
 * ADMIN_DEV_EMAIL, so this path cannot run there.
 */
async function localDevelopmentGate(
  database: D1Database,
  email: string,
  now: number,
): Promise<AdminGate> {
  await database
    .prepare(
      `INSERT OR IGNORE INTO admin_members (email, role, status, created_at, created_by)
       SELECT ?1, 'owner', 'active', ?2, 'local-development'
       WHERE NOT EXISTS (SELECT 1 FROM admin_members WHERE role = 'owner')`,
    )
    .bind(email, now)
    .run();
  const member = await database
    .prepare(
      "SELECT role, status, display_name AS displayName FROM admin_members WHERE email = ?1",
    )
    .bind(email)
    .first<{
      role: AdminRole;
      status: "active" | "disabled";
      displayName: string | null;
    }>();
  if (!member || !isAdminRole(member.role)) {
    return { status: "not-provisioned", email };
  }
  if (member.status !== "active") return { status: "disabled", email };
  return {
    status: "authorized",
    session: {
      email,
      displayName: member.displayName,
      role: member.role,
      verifiedAt: now,
    },
  };
}

export async function getAdminGate(): Promise<AdminGate> {
  let env: CloudflareEnv & AdminBindings;
  try {
    env = (await getAdminContext()).env;
  } catch {
    return { status: "unavailable" };
  }
  const database = env.CATALOG_DB;
  if (!database) return { status: "unavailable" };
  const now = Date.now();
  // Read outside the try below: Next signals dynamic rendering by throwing
  // from cookies(), and that must not be swallowed.
  const token = (await cookies()).get(sessionCookieName(env))?.value;

  try {
    const devEmail = env.ADMIN_DEV_EMAIL?.trim().toLowerCase();
    if (env.ADMIN_RUNTIME_ENV === "local" && devEmail) {
      return await localDevelopmentGate(database, devEmail, now);
    }

    if (!token) return { status: "identity-required" };
    const session = await readSession(database, token, now);
    if (!session) return { status: "identity-required" };
    // An allowlist: a role this code does not grant is never let in.
    if (!isAdminRole(session.role) || !session.status) {
      return { status: "not-provisioned", email: session.email };
    }
    if (session.status !== "active") {
      return { status: "disabled", email: session.email };
    }
    return {
      status: "authorized",
      session: {
        email: session.email,
        displayName: session.displayName,
        role: session.role,
        verifiedAt: session.verifiedAt,
      },
    };
  } catch (error) {
    // A missing table or an unreachable database must not look like a
    // signed-out visitor, and must never look like a signed-in one.
    console.error(
      "Admin sign-in check failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return { status: "unavailable" };
  }
}

/** Signed in and active, or never returns: signs out to /sign-in, or throws. */
async function requireActiveSession(): Promise<AdminSession> {
  const gate = await getAdminGate();
  if (gate.status === "identity-required") redirect("/sign-in");
  if (gate.status !== "authorized") {
    throw new Error(`Admin access denied: ${gate.status}`);
  }
  return gate.session;
}

/**
 * The platform gate, for every page and server action that is not scoped to
 * an org. A signed-out visitor is sent to sign in; anyone else without the
 * role is refused, and a `member` (outside org staff) always is, so anything
 * not explicitly switched to a scoped gate below stays closed to them.
 * `confirmAt` also requires a code entered recently, for changes that grant
 * or remove access.
 */
export async function requireAdmin(
  minimum: PlatformRole = "editor",
  options: { confirmAt?: `/${string}` } = {},
): Promise<AdminSession & { role: PlatformRole }> {
  const session = await requireActiveSession();
  const { role } = session;
  if (!isPlatformRole(role)) {
    throw new Error("Admin access denied: platform role required");
  }
  if (minimum === "owner" && role !== "owner") {
    throw new Error("Admin access denied: owner role required");
  }
  if (options.confirmAt && !isFreshSession(session)) {
    redirect(`${options.confirmAt}?confirm=required` as Route);
  }
  return { ...session, role };
}

/**
 * The gate for console pages that any active member may open (overview,
 * conventions list, activity, team, account). Platform owners and editors get
 * the platform scope. A `member` gets the orgs they belong to, read from D1
 * now; one who belongs to none is refused. Pass the scope to the queries;
 * never widen it.
 */
export async function requireConsoleAccess(): Promise<
  AdminSession & { scope: CatalogScope }
> {
  const session = await requireActiveSession();
  if (isPlatformRole(session.role)) {
    return {
      ...session,
      scope: { kind: "platform", role: session.role },
    };
  }
  if (session.role !== "member") {
    throw new Error("Admin access denied: unknown role");
  }
  const memberships = await getOrgMemberships(
    await getCatalogDatabase(),
    session.email,
  );
  if (!memberships.length) {
    throw new Error("Admin access denied: no organization");
  }
  return {
    ...session,
    scope: {
      kind: "org",
      orgIds: memberships.map((membership) => membership.orgId),
      ownedOrgIds: memberships
        .filter((membership) => membership.orgRole === "org_owner")
        .map((membership) => membership.orgId),
    },
  };
}

/**
 * The gate for one convention: its page and every server action that reads
 * or changes it, called with the id from the URL or form before anything
 * else touches the database. Platform owners and editors may act on any con;
 * a `member` only on a con whose org_id is an org they belong to (either org
 * role), checked in D1 now. A con with no org is platform-only.
 *
 * An unknown id and a forbidden one both end in notFound(), from the same
 * single query, so ids cannot be probed. Returning means the con existed and
 * the person could act on it at this moment; child ids (events, revisions)
 * must still be matched to `conventionId` in the SQL that uses them.
 */
export async function requireConventionAccess(conventionId: string): Promise<
  AdminSession & {
    conventionId: string;
    orgId: string | null;
    via: "platform" | "org";
    orgRole: OrgRole | null;
  }
> {
  const session = await requireActiveSession();
  const convention = conventionId
    ? await findConventionOrgRole(await getCatalogDatabase(), {
        conventionId,
        email: session.email,
      })
    : null;
  if (!convention) notFound();
  // Org roles count only for a `member`: platform staff never hold one, and
  // a stray org row must not change what they are.
  const via = isPlatformRole(session.role)
    ? "platform"
    : session.role === "member" && convention.orgRole
      ? "org"
      : null;
  if (!via) notFound();
  return {
    ...session,
    conventionId: convention.id,
    orgId: convention.orgId,
    via,
    orgRole: via === "org" ? convention.orgRole : null,
  };
}

/**
 * The gate for managing one org's team: the platform owner, or a `member`
 * who is an org_owner of that org (checked in D1 now). Platform editors and
 * org editors are refused, even a platform editor with an org row. An
 * unknown org and a forbidden one both end in notFound().
 * `confirmAt` requires a code entered recently, as for platform team
 * changes; pass it for anything that grants, changes or removes access.
 *
 * This only covers the org's own team and org roles. Creating or renaming
 * orgs, attaching cons and any platform role stay requireAdmin("owner").
 */
export async function requireOrgOwner(
  orgId: string,
  options: { confirmAt?: `/${string}` } = {},
): Promise<AdminSession & { orgId: string; via: "platform" | "org" }> {
  const session = await requireActiveSession();
  const org = orgId
    ? await findOrgRole(await getCatalogDatabase(), {
        orgId,
        email: session.email,
      })
    : null;
  if (!org) notFound();
  // Only a `member` holds org roles; a platform editor with a stray org row
  // gets nothing from it.
  const via =
    session.role === "owner"
      ? "platform"
      : session.role === "member" && org.orgRole === "org_owner"
        ? "org"
        : null;
  if (!via) notFound();
  if (options.confirmAt && !isFreshSession(session)) {
    redirect(`${options.confirmAt}?confirm=required` as Route);
  }
  return { ...session, orgId: org.id, via };
}
