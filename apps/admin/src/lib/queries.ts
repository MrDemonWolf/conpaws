import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  like,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import {
  adminInvites,
  adminMembers,
  auditLog,
  type Convention,
  conventionRevisions,
  conventions,
  organizations,
  orgInvites,
  orgMembers,
  type ScheduleEvent,
  scheduleEvents,
} from "../db/schema";
import { todayInTimezone, toPublicConvention } from "./catalog";
import { getCatalogDb } from "./db";
import type { ActorDirectory, CatalogScope } from "./orgs";

type CatalogDb = Awaited<ReturnType<typeof getCatalogDb>>;

/** Matches nothing: an org scope with no orgs must never mean everything. */
const NOTHING = sql`0`;

/** The cons a scope may see; undefined is the whole catalog. */
function conventionsInScope(scope: CatalogScope): SQL | undefined {
  if (scope.kind === "platform") return undefined;
  return scope.orgIds.length
    ? inArray(conventions.orgId, scope.orgIds)
    : NOTHING;
}

/**
 * The overview for one scope. Every count, draft and upcoming con is limited
 * to the scope's cons; the team count is the platform team (owners and
 * editors) for platform staff, and the active members of their orgs for org
 * staff.
 */
export async function getDashboardData(scope: CatalogScope, now = new Date()) {
  const db = await getCatalogDb();
  const inScope = conventionsInScope(scope);
  const [published, drafts, sessions, members, recent, draftItems] =
    await Promise.all([
      db
        .select({ total: count() })
        .from(conventions)
        .where(and(eq(conventions.status, "published"), inScope)),
      db
        .select({ total: count() })
        .from(conventions)
        .where(and(eq(conventions.status, "draft"), inScope)),
      inScope
        ? db
            .select({ total: count() })
            .from(scheduleEvents)
            .innerJoin(
              conventions,
              eq(scheduleEvents.conventionId, conventions.id),
            )
            .where(inScope)
        : db.select({ total: count() }).from(scheduleEvents),
      scope.kind === "platform"
        ? db
            .select({ total: count() })
            .from(adminMembers)
            .where(
              and(
                eq(adminMembers.status, "active"),
                inArray(adminMembers.role, ["owner", "editor"]),
              ),
            )
        : db
            .select({ total: countDistinct(orgMembers.memberEmail) })
            .from(orgMembers)
            .innerJoin(
              adminMembers,
              eq(orgMembers.memberEmail, adminMembers.email),
            )
            .where(
              and(
                eq(adminMembers.status, "active"),
                scope.orgIds.length
                  ? inArray(orgMembers.orgId, scope.orgIds)
                  : NOTHING,
              ),
            ),
      activityQuery(db, scope, "overview"),
      db
        .select()
        .from(conventions)
        .where(and(eq(conventions.status, "draft"), inScope))
        .orderBy(asc(conventions.startsOn))
        .limit(3),
    ]);

  // UTC−12 is the last time zone to reach a new date. Anything earlier
  // has ended everywhere; the remaining editions need their local end dates.
  const earliestToday = todayInTimezone("Etc/GMT+12", now);
  const candidates = await db
    .select({
      id: conventions.id,
      name: conventions.name,
      startsOn: conventions.startsOn,
      endsOn: conventions.endsOn,
      timezone: conventions.timezone,
      city: conventions.city,
      region: conventions.region,
      country: conventions.country,
      status: conventions.status,
    })
    .from(conventions)
    .where(
      and(
        eq(conventions.status, "published"),
        gte(conventions.endsOn, earliestToday),
        inScope,
      ),
    )
    .orderBy(
      asc(conventions.startsOn),
      asc(conventions.name),
      asc(conventions.id),
    );
  const upcoming = [];
  for (const convention of candidates) {
    if (convention.endsOn >= todayInTimezone(convention.timezone, now)) {
      upcoming.push(convention);
      if (upcoming.length === 5) break;
    }
  }

  return {
    published: published[0]?.total ?? 0,
    drafts: drafts[0]?.total ?? 0,
    sessions: sessions[0]?.total ?? 0,
    members: members[0]?.total ?? 0,
    recent,
    upcoming,
    draftItems,
  };
}

function conventionFilters(scope: CatalogScope, search?: string) {
  const conditions = [conventionsInScope(scope)];
  const query = search?.trim();
  if (query) {
    const pattern = `%${query}%`;
    conditions.push(
      or(
        like(conventions.name, pattern),
        like(conventions.acronym, pattern),
        like(conventions.city, pattern),
        like(conventions.region, pattern),
        like(conventions.country, pattern),
        like(conventions.slug, pattern),
      ),
    );
  }
  return conditions;
}

/** Each status count includes the current search, never another team's rows. */
export async function getConventionCounts(scope: CatalogScope, query?: string) {
  const db = await getCatalogDb();
  const rows = await db
    .select({ status: conventions.status, total: count() })
    .from(conventions)
    .where(and(...conventionFilters(scope, query)))
    .groupBy(conventions.status);
  const counts = { all: 0, draft: 0, published: 0, archived: 0 };
  for (const { status, total } of rows) {
    counts[status] = total;
    counts.all += total;
  }
  return counts;
}

export async function getConventions(
  scope: CatalogScope,
  input: { query?: string; status?: string; newestFirst?: boolean } = {},
) {
  const db = await getCatalogDb();
  const conditions = conventionFilters(scope, input.query);
  if (
    input.status === "draft" ||
    input.status === "published" ||
    input.status === "archived"
  ) {
    conditions.push(eq(conventions.status, input.status));
  }
  return db
    .select()
    .from(conventions)
    .where(and(...conditions))
    .orderBy(
      input.newestFirst
        ? desc(conventions.startsOn)
        : asc(conventions.startsOn),
      asc(conventions.name),
    );
}

/**
 * The convention and its sessions, without revision history. Session edits
 * and publish use this so they do not read every snapshot. It does not
 * authorize: call it only with the id requireConventionAccess returned.
 */
export async function getConventionWithSessions(id: string) {
  return loadConventionWithSessions(await getCatalogDb(), id);
}

async function loadConventionWithSessions(db: CatalogDb, id: string) {
  const [convention] = await db
    .select()
    .from(conventions)
    .where(eq(conventions.id, id))
    .limit(1);
  if (!convention) return null;
  const sessions = await db
    .select()
    .from(scheduleEvents)
    .where(eq(scheduleEvents.conventionId, id))
    .orderBy(asc(scheduleEvents.startsAt));
  return { convention, sessions };
}

/** History rows. snapshot_json stays out of this list; it is loaded once below. */
const revisionMetadata = {
  id: conventionRevisions.id,
  revision: conventionRevisions.revision,
  summary: conventionRevisions.summary,
  actorEmail: conventionRevisions.actorEmail,
  createdAt: conventionRevisions.createdAt,
  sourceUrl: conventionRevisions.sourceUrl,
  sourceVerifiedAt: conventionRevisions.sourceVerifiedAt,
};

/**
 * One con, its sessions, revision metadata, and the live snapshot.
 * The history list is metadata only. The snapshot is a second query for the
 * published revision of this convention, or null when nothing is published.
 * It does not authorize: call it only with the id requireConventionAccess
 * returned.
 */
export async function getConventionWorkspace(id: string) {
  const db = await getCatalogDb();
  const loaded = await loadConventionWithSessions(db, id);
  if (!loaded) return null;
  const { convention } = loaded;
  const [revisions, liveRows] = await Promise.all([
    db
      .select(revisionMetadata)
      .from(conventionRevisions)
      .where(eq(conventionRevisions.conventionId, id))
      .orderBy(desc(conventionRevisions.revision)),
    convention.publishedRevision == null
      ? Promise.resolve([])
      : db
          .select({ snapshotJson: conventionRevisions.snapshotJson })
          .from(conventionRevisions)
          .where(
            and(
              eq(conventionRevisions.conventionId, id),
              eq(conventionRevisions.revision, convention.publishedRevision),
            ),
          )
          .limit(1),
  ]);
  return {
    ...loaded,
    revisions,
    liveSnapshot: liveRows[0]?.snapshotJson ?? null,
  };
}

export async function getMembers() {
  return (await getCatalogDb())
    .select()
    .from(adminMembers)
    .orderBy(asc(adminMembers.role), asc(adminMembers.email));
}

export async function getInvites() {
  return (await getCatalogDb())
    .select()
    .from(adminInvites)
    .orderBy(desc(adminInvites.createdAt));
}

/**
 * The audit rows a scope may read. The platform owner reads everything and a
 * platform editor reads catalog edits. Org staff read only rows about their
 * orgs' cons and their own orgs' team events, never sign-ins or the platform
 * team.
 *
 * A con's rows reach org staff only after its most recent hand-over, which
 * is the hand-over to their org (only attachConvention sets org_id, and it
 * always writes that row). Whatever happened while another org or the
 * platform team had it stays out, and so does every hand-over row
 * (convention.org-attached and convention.org-detached name the other org):
 * each one is at or before that latest hand-over. A con with no hand-over
 * row shows nothing. audit_log refuses updates and deletes, so its rowid is
 * insertion order; created_at has only whole seconds.
 */
function activityInScope(db: CatalogDb, scope: CatalogScope) {
  if (scope.kind === "platform") {
    // Schedule edits also use the convention as their audit resource.
    return scope.role === "owner"
      ? undefined
      : eq(auditLog.resourceType, "convention");
  }
  if (!scope.orgIds.length) return NOTHING;
  return or(
    and(
      eq(auditLog.resourceType, "convention"),
      inArray(
        auditLog.resourceId,
        db
          .select({ id: conventions.id })
          .from(conventions)
          .where(inArray(conventions.orgId, scope.orgIds)),
      ),
      sql`${auditLog}.rowid > (
        SELECT MAX(handover.rowid) FROM ${auditLog} handover
        WHERE handover.resource_type = 'convention'
          AND handover.resource_id = ${auditLog.resourceId}
          AND handover.action = 'convention.org-attached'
      )`,
    ),
    and(
      eq(auditLog.resourceType, "organization"),
      inArray(auditLog.resourceId, scope.orgIds),
    ),
  );
}

function activityQuery(
  db: CatalogDb,
  scope: CatalogScope,
  view: "overview" | "activity",
) {
  return db
    .select({
      ...getTableColumns(auditLog),
      actorDisplayName: adminMembers.displayName,
    })
    .from(auditLog)
    .leftJoin(adminMembers, eq(auditLog.actorEmail, adminMembers.email))
    .where(
      and(
        activityInScope(db, scope),
        view === "overview"
          ? ne(auditLog.action, "admin.signed-in")
          : undefined,
      ),
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(view === "overview" ? 6 : 100);
}

export async function getRecentActivity(scope: CatalogScope) {
  return activityQuery(await getCatalogDb(), scope, "activity");
}

/**
 * Who org staff may see by name (see actorLabel): the people on these orgs'
 * teams, and the platform team so its members can be shown as "ConPaws
 * staff". Null for a platform viewer (no org ids), who sees everyone. Pass
 * the org ids a gate returned.
 */
export async function getActorDirectory(
  orgIds: readonly string[] | null,
): Promise<ActorDirectory | null> {
  if (!orgIds) return null;
  const db = await getCatalogDb();
  const [team, staff] = await Promise.all([
    orgIds.length
      ? db
          .selectDistinct({ email: orgMembers.memberEmail })
          .from(orgMembers)
          .where(inArray(orgMembers.orgId, [...orgIds]))
      : Promise.resolve([]),
    db
      .select({ email: adminMembers.email })
      .from(adminMembers)
      .where(inArray(adminMembers.role, ["owner", "editor"])),
  ]);
  return {
    team: new Set(team.map((row) => row.email)),
    staff: new Set(staff.map((row) => row.email)),
  };
}

/*
 * Organization reads. None of these authorize: call them only after the
 * page's gate, and only with an org id that gate allowed.
 */

/** Every org with its team, live invite and con counts. Platform owner only. */
export async function getOrganizations(now = Date.now()) {
  return (await getCatalogDb())
    .select({
      id: organizations.id,
      name: organizations.name,
      createdAt: organizations.createdAt,
      members: sql<number>`(SELECT COUNT(*) FROM org_members m WHERE m.org_id = ${organizations.id})`,
      invites: sql<number>`(SELECT COUNT(*) FROM org_invites i WHERE i.org_id = ${organizations.id} AND i.expires_at > ${now})`,
      conventions: sql<number>`(SELECT COUNT(*) FROM conventions c WHERE c.org_id = ${organizations.id})`,
    })
    .from(organizations)
    .orderBy(sql`${organizations.name} COLLATE NOCASE`, asc(organizations.id));
}

export async function getOrganization(id: string) {
  const [organization] = await (await getCatalogDb())
    .select()
    .from(organizations)
    .where(eq(organizations.id, id))
    .limit(1);
  return organization ?? null;
}

/**
 * One org's team: its members (owners first) and its invites. Only the org's
 * own rows; nothing here says whether an address is on another org or on
 * the platform team.
 */
export async function getOrgTeam(orgId: string) {
  const db = await getCatalogDb();
  const [members, invites] = await Promise.all([
    db
      .select({
        email: orgMembers.memberEmail,
        orgRole: orgMembers.orgRole,
        joinedAt: orgMembers.createdAt,
        displayName: adminMembers.displayName,
        status: adminMembers.status,
      })
      .from(orgMembers)
      .innerJoin(adminMembers, eq(orgMembers.memberEmail, adminMembers.email))
      .where(eq(orgMembers.orgId, orgId))
      .orderBy(desc(orgMembers.orgRole), asc(orgMembers.memberEmail)),
    db
      .select({
        email: orgInvites.email,
        orgRole: orgInvites.orgRole,
        expiresAt: orgInvites.expiresAt,
      })
      .from(orgInvites)
      .where(eq(orgInvites.orgId, orgId))
      .orderBy(desc(orgInvites.createdAt), asc(orgInvites.email)),
  ]);
  return { members, invites };
}

export type OrgTeam = Awaited<ReturnType<typeof getOrgTeam>>;

/** Every con and the org that maintains it, for the platform owner's hand-over forms. */
export async function getConventionOrgs() {
  return (await getCatalogDb())
    .select({
      id: conventions.id,
      name: conventions.name,
      startsOn: conventions.startsOn,
      status: conventions.status,
      orgId: conventions.orgId,
    })
    .from(conventions)
    .orderBy(asc(conventions.name), asc(conventions.startsOn));
}

/** Which orgs each address is on, for the platform owner's team page. */
export async function getOrgMembershipList() {
  return (await getCatalogDb())
    .select({
      email: orgMembers.memberEmail,
      orgId: organizations.id,
      orgName: organizations.name,
      orgRole: orgMembers.orgRole,
    })
    .from(orgMembers)
    .innerJoin(organizations, eq(orgMembers.orgId, organizations.id))
    .orderBy(asc(organizations.name));
}

export function buildPublicSnapshot(input: {
  convention: Convention;
  sessions: ScheduleEvent[];
  revision: number;
}) {
  return toPublicConvention({
    convention: input.convention,
    revision: input.revision,
    sessions: input.sessions,
  });
}
