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
  orgMembers,
  type ScheduleEvent,
  scheduleEvents,
} from "../db/schema";
import { todayInTimezone, toPublicConvention } from "./catalog";
import { getCatalogDb } from "./db";
import type { CatalogScope } from "./orgs";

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

export async function getConventions(
  scope: CatalogScope,
  input: { query?: string; status?: string } = {},
) {
  const db = await getCatalogDb();
  const conditions = [conventionsInScope(scope)];
  const query = input.query?.trim();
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
    .orderBy(asc(conventions.startsOn), asc(conventions.name));
}

/**
 * One con with its schedule and revisions, by id. It does not authorize:
 * call it only with the id requireConventionAccess returned.
 */
export async function getConventionWorkspace(id: string) {
  const db = await getCatalogDb();
  const [convention] = await db
    .select()
    .from(conventions)
    .where(eq(conventions.id, id))
    .limit(1);
  if (!convention) return null;

  const [sessions, revisions] = await Promise.all([
    db
      .select()
      .from(scheduleEvents)
      .where(eq(scheduleEvents.conventionId, id))
      .orderBy(asc(scheduleEvents.startsAt)),
    db
      .select()
      .from(conventionRevisions)
      .where(eq(conventionRevisions.conventionId, id))
      .orderBy(desc(conventionRevisions.revision)),
  ]);

  return { convention, sessions, revisions };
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
