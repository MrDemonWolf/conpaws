/**
 * Organization lookups and changes on the catalog D1. Every function takes
 * the database and trusts nothing else: ids are matched in SQL at call time,
 * never taken from a form or a list the browser saw earlier.
 *
 * These do not authorize anyone. Pages and actions reach them through the
 * gates in auth.ts (requireConsoleAccess, requireConventionAccess,
 * requireOrgOwner), which call the read helpers here.
 *
 * Audit rows for org team events use resource_type 'organization' and the
 * org id as resource_id, so an org's own activity view can select them.
 */

export type OrgRole = "org_owner" | "org_editor";

export const ORG_ROLES: readonly OrgRole[] = ["org_owner", "org_editor"];

export function isOrgRole(value: string): value is OrgRole {
  return value === "org_owner" || value === "org_editor";
}

export const orgRoleLabels: Record<OrgRole, string> = {
  org_owner: "org owner",
  org_editor: "org editor",
};

/** The same names at the start of a line or badge. */
export const orgRoleTitles: Record<OrgRole, string> = {
  org_owner: "Org owner",
  org_editor: "Org editor",
};

/**
 * What a console page may show, from requireConsoleAccess. `platform` is the
 * whole catalog; its activity also depends on the platform role. `org` is
 * only the cons whose org_id is in `orgIds`, their audit rows, and the team
 * events of those orgs; `ownedOrgIds` are the orgs where the person is
 * org_owner. Pass it to the queries as returned; never build or widen one.
 */
export type CatalogScope =
  | { kind: "platform"; role: "owner" | "editor" }
  | { kind: "org"; orgIds: string[]; ownedOrgIds: string[] };

export interface OrgMembership {
  orgId: string;
  orgRole: OrgRole;
}

/** The orgs this address belongs to, with its role in each. */
export async function getOrgMemberships(
  database: D1Database,
  email: string,
): Promise<OrgMembership[]> {
  const { results } = await database
    .prepare(
      `SELECT org_id AS orgId, org_role AS orgRole FROM org_members
       WHERE member_email = ?1
       ORDER BY org_id`,
    )
    .bind(email)
    .all<OrgMembership>();
  return results;
}

export interface NamedOrgMembership extends OrgMembership {
  orgName: string;
}

/** The same, with each org's name, ordered by name. */
export async function getNamedOrgMemberships(
  database: D1Database,
  email: string,
): Promise<NamedOrgMembership[]> {
  const { results } = await database
    .prepare(
      `SELECT m.org_id AS orgId, o.name AS orgName, m.org_role AS orgRole
       FROM org_members m JOIN organizations o ON o.id = m.org_id
       WHERE m.member_email = ?1
       ORDER BY o.name COLLATE NOCASE, o.id`,
    )
    .bind(email)
    .all<NamedOrgMembership>();
  return results;
}

/**
 * What the console shell shows about the signed-in person. It only decides
 * what to show: every page and action still checks access with its own
 * gate.
 *
 * - `badge`: the platform role, or for org staff their org role and org
 *   name, never a platform role.
 * - `orgs`: the orgs org staff belong to, for the account menu.
 * - `manageOrganizations`: the Organizations screen, the platform owner's.
 */
export interface ConsoleAccount {
  kind: "platform" | "org";
  badge: string;
  orgs: { name: string; role: string }[];
  manageOrganizations: boolean;
}

/**
 * Null when there is nothing to show: a `member` in no org, or a role this
 * code does not know.
 */
export function consoleAccount(
  role: string,
  memberships: readonly NamedOrgMembership[],
): ConsoleAccount | null {
  if (role === "owner" || role === "editor") {
    return {
      kind: "platform",
      badge: role === "owner" ? "Owner" : "Editor",
      orgs: [],
      manageOrganizations: role === "owner",
    };
  }
  const [first] = memberships;
  if (role !== "member" || !first) return null;
  return {
    kind: "org",
    badge:
      memberships.length === 1
        ? `${orgRoleTitles[first.orgRole]} · ${first.orgName}`
        : `Org staff · ${memberships.length} organizations`,
    orgs: memberships.map((membership) => ({
      name: membership.orgName,
      role: orgRoleTitles[membership.orgRole],
    })),
    manageOrganizations: false,
  };
}

/** The console account for this person, read from D1 now. */
export async function loadConsoleAccount(
  database: D1Database,
  person: { email: string; role: string },
) {
  return consoleAccount(
    person.role,
    person.role === "member"
      ? await getNamedOrgMemberships(database, person.email)
      : [],
  );
}

/**
 * Who on the catalog org staff may see by name: `team` is everyone on their
 * orgs' teams, `staff` the platform owners and editors. Built by
 * getActorDirectory; null means a platform viewer, who sees everyone.
 */
export interface ActorDirectory {
  team: ReadonlySet<string>;
  staff: ReadonlySet<string>;
}

/**
 * How an audit or revision actor is shown. Org staff see the name and email
 * of people on their own team only. Anyone else is "ConPaws staff" (the
 * platform team) or "Previous maintainer" (someone removed from the team,
 * or another org's member before the con changed hands), so the console
 * never tells a partner who is on the platform team or on another org.
 */
export function actorLabel(
  actor: { email: string; displayName?: string | null },
  directory: ActorDirectory | null,
) {
  if (!directory || directory.team.has(actor.email)) {
    return actor.displayName
      ? `${actor.displayName} (${actor.email})`
      : actor.email;
  }
  return directory.staff.has(actor.email)
    ? "ConPaws staff"
    : "Previous maintainer";
}

/**
 * The con with this id, its org, and this address's role in that org (null
 * when the con has no org or the address is not in it). Null when there is
 * no such con.
 */
export async function findConventionOrgRole(
  database: D1Database,
  input: { conventionId: string; email: string },
) {
  return database
    .prepare(
      `SELECT c.id AS id, c.org_id AS orgId, m.org_role AS orgRole
       FROM conventions c
       LEFT JOIN org_members m
         ON m.org_id = c.org_id AND m.member_email = ?2
       WHERE c.id = ?1`,
    )
    .bind(input.conventionId, input.email)
    .first<{ id: string; orgId: string | null; orgRole: OrgRole | null }>();
}

/**
 * The org with this id and this address's role in it (null when not a
 * member). Null when there is no such org.
 */
export async function findOrgRole(
  database: D1Database,
  input: { orgId: string; email: string },
) {
  return database
    .prepare(
      `SELECT o.id AS id, m.org_role AS orgRole
       FROM organizations o
       LEFT JOIN org_members m
         ON m.org_id = o.id AND m.member_email = ?2
       WHERE o.id = ?1`,
    )
    .bind(input.orgId, input.email)
    .first<{ id: string; orgRole: OrgRole | null }>();
}

/**
 * Removes an address from one org, in one batch, and returns whether it was
 * removed. The caller must already hold requireOrgOwner(orgId).
 *
 * - An org always keeps an org owner: removing its last org_owner changes
 *   nothing and returns false. Promote someone else first.
 * - A platform `member` left in no org loses their admin_members row, which
 *   ends their sessions (ON DELETE CASCADE) and stops further codes. Codes
 *   already sent are retired too. A live org invite elsewhere still lets them
 *   back in through sign-in, as for anyone invited.
 * - A disabled `member` row stays: deleting it would let a later org invite
 *   undo the platform owner's decision to switch them off.
 * - Platform owners and editors keep their platform membership.
 */
export async function removeOrgMember(
  database: D1Database,
  input: { orgId: string; email: string; actorEmail: string; now: number },
) {
  const { orgId, email, actorEmail, now } = input;
  const [removed] = await database.batch([
    database
      .prepare(
        `DELETE FROM org_members
         WHERE org_id = ?1 AND member_email = ?2
           AND (
             org_role != 'org_owner'
             OR (SELECT COUNT(*) FROM org_members
                 WHERE org_id = ?1 AND org_role = 'org_owner') > 1
           )`,
      )
      .bind(orgId, email),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'org.member-removed', 'organization', ?3, ?4
         WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actorEmail,
        orgId,
        `Removed ${email} from the organization`,
      ),
    database
      .prepare(
        `DELETE FROM admin_members
         WHERE email = ?1 AND role = 'member' AND status = 'active'
           AND NOT EXISTS (SELECT 1 FROM org_members WHERE member_email = ?1)`,
      )
      .bind(email),
    // Only when the membership row above was just deleted.
    database
      .prepare(
        `UPDATE admin_sign_in_codes SET consumed_at = ?2
         WHERE changes() = 1 AND email = ?1 AND consumed_at IS NULL`,
      )
      .bind(email, now),
  ]);
  return removed?.meta.changes === 1;
}

/**
 * Sets one org member's org role, in one batch, and returns whether it
 * changed. The caller must already hold requireOrgOwner(orgId). Like
 * removeOrgMember, it never demotes an org's last org_owner.
 */
export async function changeOrgRole(
  database: D1Database,
  input: { orgId: string; email: string; orgRole: OrgRole; actorEmail: string },
) {
  const { orgId, email, orgRole, actorEmail } = input;
  const [updated] = await database.batch([
    database
      .prepare(
        `UPDATE org_members SET org_role = ?3
         WHERE org_id = ?1 AND member_email = ?2
           AND (
             ?3 = 'org_owner'
             OR org_role != 'org_owner'
             OR (SELECT COUNT(*) FROM org_members
                 WHERE org_id = ?1 AND org_role = 'org_owner') > 1
           )`,
      )
      .bind(orgId, email, orgRole),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'org.role-updated', 'organization', ?3, ?4
         WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actorEmail,
        orgId,
        `Set ${email} to ${orgRoleLabels[orgRole]}`,
      ),
  ]);
  return updated?.meta.changes === 1;
}

/** This address's role in this org, or null when it is not a member. */
export async function findOrgMemberRole(
  database: D1Database,
  input: { orgId: string; email: string },
) {
  const row = await database
    .prepare(
      "SELECT org_role AS orgRole FROM org_members WHERE org_id = ?1 AND member_email = ?2",
    )
    .bind(input.orgId, input.email)
    .first<{ orgRole: OrgRole }>();
  return row?.orgRole ?? null;
}
