import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  gte,
  like,
  ne,
  or,
} from "drizzle-orm";
import {
  adminInvites,
  adminMembers,
  auditLog,
  type Convention,
  conventionRevisions,
  conventions,
  type ScheduleEvent,
  scheduleEvents,
} from "../db/schema";
import { todayInTimezone, toPublicConvention } from "./catalog";
import { getCatalogDb } from "./db";
import type { AdminRole } from "./sign-in";

export async function getDashboardData(role: AdminRole, now = new Date()) {
  const db = await getCatalogDb();
  const [published, drafts, sessions, members, recent, draftItems] =
    await Promise.all([
      db
        .select({ total: count() })
        .from(conventions)
        .where(eq(conventions.status, "published")),
      db
        .select({ total: count() })
        .from(conventions)
        .where(eq(conventions.status, "draft")),
      db.select({ total: count() }).from(scheduleEvents),
      db
        .select({ total: count() })
        .from(adminMembers)
        .where(eq(adminMembers.status, "active")),
      activityQuery(db, role, "overview"),
      db
        .select()
        .from(conventions)
        .where(eq(conventions.status, "draft"))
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
  input: { query?: string; status?: string } = {},
) {
  const db = await getCatalogDb();
  const conditions = [];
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
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(conventions.startsOn), asc(conventions.name));
}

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

function activityQuery(
  db: Awaited<ReturnType<typeof getCatalogDb>>,
  role: AdminRole,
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
        // Schedule edits also use the convention as their audit resource.
        role === "owner" ? undefined : eq(auditLog.resourceType, "convention"),
        view === "overview"
          ? ne(auditLog.action, "admin.signed-in")
          : undefined,
      ),
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(view === "overview" ? 6 : 100);
}

export async function getRecentActivity(role: AdminRole) {
  return activityQuery(await getCatalogDb(), role, "activity");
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
