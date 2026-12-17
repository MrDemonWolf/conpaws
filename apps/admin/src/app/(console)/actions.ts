"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { inviteEmail, sendAdminEmail } from "../../lib/admin-email";
import { adminEmailAddress } from "../../lib/admin-email-address";
import { auditStatement } from "../../lib/audit";
import { requireAdmin, requireConventionAccess } from "../../lib/auth";
import {
  conventionInputSchema,
  formString,
  getPublicationIssues,
  isUniqueConstraintError,
  memberInputSchema,
  publicConventionSchema,
  samePublishedRevision,
  scheduleEventInputSchema,
  todayInTimezone,
} from "../../lib/catalog";
import { getAdminBindings, getCatalogDatabase } from "../../lib/db";
import { adminPublicUrl } from "../../lib/public-url";
import {
  buildPublicSnapshot,
  getConventionWithSessions,
} from "../../lib/queries";
import { invalidSessionEnd } from "../../lib/session-order";
import { ADMIN_ROLE_SQL, isAdminRole, SIGN_IN_POLICY } from "../../lib/sign-in";

function conventionValues(formData: FormData) {
  return conventionInputSchema.safeParse({
    name: formString(formData, "name"),
    acronym: formString(formData, "acronym"),
    slug: formString(formData, "slug"),
    city: formString(formData, "city"),
    region: formString(formData, "region"),
    country: formString(formData, "country"),
    startsOn: formString(formData, "startsOn"),
    endsOn: formString(formData, "endsOn"),
    timezone: formString(formData, "timezone"),
    venue: formString(formData, "venue"),
    officialUrl: formString(formData, "officialUrl"),
    availability: formString(formData, "availability") || "unknown",
    scheduleStatus: formString(formData, "scheduleStatus") || "not-released",
    sourceVerifiedAt: formString(formData, "sourceVerifiedAt"),
  });
}

function sessionMinute(formData: FormData, name: "startsAt" | "endsAt") {
  const date = `${name}Date`;
  const time = `${name}Time`;
  // A form opened before the split still posts one local timestamp.
  if (!formData.has(date) && !formData.has(time))
    return formString(formData, name);
  return `${formString(formData, date)}T${formString(formData, time)}`;
}

// The growing fields wrap long text. Keep pasted line breaks out of list labels.
function sessionLabel(formData: FormData, name: "title" | "room") {
  return formString(formData, name).replace(/[\r\n]+/g, " ");
}

function eventValues(formData: FormData) {
  return scheduleEventInputSchema.safeParse({
    title: sessionLabel(formData, "title"),
    // Form submission expands textarea line endings before encoding them.
    description: formString(formData, "description").replace(/\r\n/g, "\n"),
    room: sessionLabel(formData, "room"),
    startsAt: sessionMinute(formData, "startsAt"),
    endsAt: sessionMinute(formData, "endsAt"),
    status: formString(formData, "status") || "scheduled",
  });
}

function invalidSessionField(
  formData: FormData,
  parsed: ReturnType<typeof eventValues>,
) {
  if (parsed.success) return undefined;
  const field = parsed.error.issues[0]?.path[0];
  if (field !== "startsAt" && field !== "endsAt") return field;
  // The stored value combines two controls. Point at the one that needs changing.
  const local = sessionMinute(formData, field);
  const date = conventionInputSchema.shape.startsOn.safeParse(
    local.split("T", 1)[0],
  );
  if (!date.success) return `${field}Date`;
  return field === "endsAt"
    ? (invalidSessionEnd(sessionMinute(formData, "startsAt"), local) ?? field)
    : field;
}

function validationQuery(
  error: "invalid" | "invalid-event" | "event-date",
  field: PropertyKey | undefined,
  sessionId?: string,
) {
  const params = new URLSearchParams({ error });
  if (typeof field === "string") params.set("field", field);
  if (sessionId) params.set("session", sessionId);
  return params.toString();
}

function outsideConventionDates(
  { startsAt, endsAt }: { startsAt: string; endsAt: string },
  { startsOn, endsOn }: { startsOn: string; endsOn: string },
) {
  const start = startsAt.slice(0, 10);
  if (start < startsOn || start > endsOn) return "startsAt";
  if (endsAt.slice(0, 10) > endsOn) return "endsAt";
}

function nextTimestamp(expected: number) {
  return Math.max(Date.now(), expected + 1);
}

/**
 * The convention that still owns this public URL goes back to draft.
 * Leaving it `published` with a null slug kept its old snapshot in the
 * public list beside the convention that took the URL.
 *
 * Org staff (`withinOrg` set) may only take a URL from a con of that same
 * org. Another org's con or a staff con keeps its URL, so the publish fails
 * on the unique published slug instead of unpublishing a con they cannot see.
 */
function releasePublicSlug(
  database: D1Database,
  input: {
    slug: string;
    conventionId: string;
    revisionId: string;
    actorEmail: string;
    now: number;
    withinOrg: string | null;
  },
) {
  const auditId = crypto.randomUUID();
  return [
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'convention.unpublished', 'convention', id,
           'Returned to draft because another convention took its public URL'
         FROM conventions
         WHERE published_slug = ? AND id <> ?
           AND (? IS NULL OR org_id = ?)
           AND EXISTS (SELECT 1 FROM convention_revisions WHERE id = ?)`,
      )
      .bind(
        auditId,
        input.actorEmail,
        input.slug,
        input.conventionId,
        input.withinOrg,
        input.withinOrg,
        input.revisionId,
      ),
    database
      .prepare(
        `UPDATE conventions
         SET status = 'draft', published_slug = NULL, updated_by = ?, updated_at = MAX(updated_at + 1, ?)
         WHERE id = (SELECT resource_id FROM audit_log WHERE id = ?)`,
      )
      .bind(input.actorEmail, input.now, auditId),
  ] as const;
}

/** Platform staff only: a new con has no org until the owner attaches one. */
export async function createConvention(formData: FormData) {
  const actor = await requireAdmin();
  const parsed = conventionValues(formData);
  if (!parsed.success) {
    const query = validationQuery("invalid", parsed.error.issues[0]?.path[0]);
    redirect(`/conventions/new?${query}`);
  }

  const values = parsed.data;
  const database = await getCatalogDatabase();
  const existing = await database
    .prepare("SELECT id FROM conventions WHERE slug = ?")
    .bind(values.slug)
    .first();
  if (existing) redirect("/conventions/new?error=slug");

  const id = crypto.randomUUID();
  const now = Date.now();
  try {
    await database.batch([
      database
        .prepare(
          `INSERT INTO conventions (
            id, slug, name, acronym, city, region, country, starts_on, ends_on,
            timezone, venue, official_url, availability, schedule_status,
            source_verified_at, status, created_by, updated_by,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?)`,
        )
        .bind(
          id,
          values.slug,
          values.name,
          values.acronym,
          values.city,
          values.region,
          values.country,
          values.startsOn,
          values.endsOn,
          values.timezone,
          values.venue,
          values.officialUrl,
          values.availability,
          values.scheduleStatus,
          values.sourceVerifiedAt,
          actor.email,
          actor.email,
          now,
          now,
        ),
      auditStatement(database, {
        actor: actor.email,
        action: "convention.created",
        resourceType: "convention",
        resourceId: id,
        summary: `Created ${values.name} as a draft`,
      }),
    ]);
  } catch {
    redirect("/conventions/new?error=slug");
  }

  revalidatePath("/overview");
  revalidatePath("/conventions");
  redirect(`/conventions/${id}`);
}

/**
 * Saves the draft details. The form's fields never reach org_id or
 * listing_source: only the org hand-over changes those.
 *
 * Org staff cannot change the slug: a submitted one is ignored and never
 * checked. Slugs are unique across the whole catalog, so a save that could
 * fail on one would tell them whether any con (a staff draft, another org's)
 * uses it.
 */
export async function updateConvention(formData: FormData) {
  const actor = await requireConventionAccess(formString(formData, "id"));
  const id = actor.conventionId;
  const keepSlug = actor.via === "org";
  const expectedUpdatedAt = Number(formString(formData, "updatedAt"));
  const parsed = conventionValues(formData);
  if (!parsed.success || !Number.isFinite(expectedUpdatedAt)) {
    const query = validationQuery(
      "invalid",
      parsed.success ? undefined : parsed.error.issues[0]?.path[0],
    );
    redirect(`/conventions/${id}?${query}`);
  }

  const values = parsed.data;
  const database = await getCatalogDatabase();
  const outOfRangeEvent = await database
    .prepare(
      `SELECT id FROM schedule_events
       WHERE convention_id = ?
         AND (substr(starts_at, 1, 10) < ? OR substr(ends_at, 1, 10) > ?)
       LIMIT 1`,
    )
    .bind(id, values.startsOn, values.endsOn)
    .first();
  if (outOfRangeEvent) redirect(`/conventions/${id}?error=date-range`);
  if (!keepSlug) {
    const duplicate = await database
      .prepare("SELECT id FROM conventions WHERE slug = ? AND id != ?")
      .bind(values.slug, id)
      .first();
    if (duplicate) redirect(`/conventions/${id}?error=slug`);
  }

  let result: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    result = await database.batch([
      database
        .prepare(
          `UPDATE conventions SET
            slug = COALESCE(?, slug), name = ?, acronym = ?, city = ?, region = ?, country = ?,
            starts_on = ?, ends_on = ?, timezone = ?, venue = ?, official_url = ?,
            availability = ?, schedule_status = ?, source_verified_at = ?,
            updated_by = ?, updated_at = ?
           WHERE id = ? AND updated_at = ?`,
        )
        .bind(
          keepSlug ? null : values.slug,
          values.name,
          values.acronym,
          values.city,
          values.region,
          values.country,
          values.startsOn,
          values.endsOn,
          values.timezone,
          values.venue,
          values.officialUrl,
          values.availability,
          values.scheduleStatus,
          values.sourceVerifiedAt,
          actor.email,
          nextTimestamp(expectedUpdatedAt),
          id,
          expectedUpdatedAt,
        ),
      database
        .prepare(
          `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
           SELECT ?, ?, 'convention.updated', 'convention', ?, ? WHERE changes() = 1`,
        )
        .bind(crypto.randomUUID(), actor.email, id, `Updated ${values.name}`),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect(`/conventions/${id}?error=slug`);
    }
    throw error;
  }
  if (result[0]?.meta.changes !== 1)
    redirect(`/conventions/${id}?error=conflict`);
  revalidatePath("/overview");
  revalidatePath("/conventions");
  revalidatePath(`/conventions/${id}`);
  redirect(`/conventions/${id}?saved=details`);
}

export async function createScheduleEvent(formData: FormData) {
  const actor = await requireConventionAccess(
    formString(formData, "conventionId"),
  );
  const { conventionId } = actor;
  const expectedUpdatedAt = Number(formString(formData, "updatedAt"));
  const parsed = eventValues(formData);
  if (!parsed.success || !Number.isFinite(expectedUpdatedAt)) {
    const query = validationQuery(
      "invalid-event",
      invalidSessionField(formData, parsed),
    );
    redirect(`/conventions/${conventionId}?${query}#add-session`);
  }

  const workspace = await getConventionWithSessions(conventionId);
  if (!workspace) redirect("/conventions?error=missing");
  const outside = outsideConventionDates(parsed.data, workspace.convention);
  if (outside) {
    const query = validationQuery("event-date", outside);
    redirect(`/conventions/${conventionId}?${query}#add-session`);
  }

  const database = await getCatalogDatabase();
  const eventId = crypto.randomUUID();
  const now = nextTimestamp(expectedUpdatedAt);
  const result = await database.batch([
    database
      .prepare(
        `INSERT INTO schedule_events (
          id, convention_id, title, description, room, starts_at, ends_at,
          status, updated_by, updated_at
        ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
          FROM conventions WHERE id = ? AND updated_at = ?`,
      )
      .bind(
        eventId,
        conventionId,
        parsed.data.title,
        parsed.data.description,
        parsed.data.room,
        parsed.data.startsAt,
        parsed.data.endsAt,
        parsed.data.status,
        actor.email,
        now,
        conventionId,
        expectedUpdatedAt,
      ),
    database
      .prepare(
        `UPDATE conventions SET updated_at = ?, updated_by = ?
         WHERE id = ? AND updated_at = ?
           AND EXISTS (SELECT 1 FROM schedule_events WHERE id = ?)`,
      )
      .bind(now, actor.email, conventionId, expectedUpdatedAt, eventId),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'schedule_event.created', 'convention', ?, ?
         WHERE EXISTS (SELECT 1 FROM conventions WHERE id = ? AND updated_at = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        conventionId,
        `Added “${parsed.data.title}” to ${workspace.convention.name}`,
        conventionId,
        now,
      ),
  ]);

  if (result[0]?.meta.changes !== 1) {
    redirect(`/conventions/${conventionId}?error=conflict`);
  }
  revalidatePath(`/conventions/${conventionId}`);
  revalidatePath("/overview");
  redirect(`/conventions/${conventionId}?saved=session`);
}

/** The event must belong to the con the gate checked, here and in SQL. */
export async function updateScheduleEvent(formData: FormData) {
  const actor = await requireConventionAccess(
    formString(formData, "conventionId"),
  );
  const { conventionId } = actor;
  const eventId = formString(formData, "eventId");
  const expectedEventUpdatedAt = Number(formString(formData, "eventUpdatedAt"));
  const expectedConventionUpdatedAt = Number(
    formString(formData, "conventionUpdatedAt"),
  );
  const workspace = await getConventionWithSessions(conventionId);
  if (!workspace) redirect("/conventions?error=missing");
  const session = workspace.sessions.find((event) => event.id === eventId);
  if (!session) redirect("/conventions?error=missing");
  const anchor = `#session-${encodeURIComponent(session.id)}`;
  const parsed = eventValues(formData);
  if (
    !parsed.success ||
    !Number.isFinite(expectedEventUpdatedAt) ||
    !Number.isFinite(expectedConventionUpdatedAt)
  ) {
    const query = validationQuery(
      "invalid-event",
      invalidSessionField(formData, parsed),
      session.id,
    );
    redirect(`/conventions/${conventionId}?${query}${anchor}`);
  }

  const outside = outsideConventionDates(parsed.data, workspace.convention);
  if (outside) {
    const query = validationQuery("event-date", outside, session.id);
    redirect(`/conventions/${conventionId}?${query}${anchor}`);
  }

  const database = await getCatalogDatabase();
  const now = nextTimestamp(expectedConventionUpdatedAt);
  const results = await database.batch([
    database
      .prepare(
        `UPDATE schedule_events SET
           title = ?, description = ?, room = ?, starts_at = ?, ends_at = ?,
           status = ?, updated_by = ?, updated_at = ?
         WHERE id = ? AND convention_id = ? AND updated_at = ?
           AND EXISTS (
             SELECT 1 FROM conventions
             WHERE id = ? AND updated_at = ?
           )`,
      )
      .bind(
        parsed.data.title,
        parsed.data.description,
        parsed.data.room,
        parsed.data.startsAt,
        parsed.data.endsAt,
        parsed.data.status,
        actor.email,
        now,
        eventId,
        conventionId,
        expectedEventUpdatedAt,
        conventionId,
        expectedConventionUpdatedAt,
      ),
    database
      .prepare(
        `UPDATE conventions SET updated_at = ?, updated_by = ?
         WHERE id = ? AND updated_at = ?
           AND EXISTS (
             SELECT 1 FROM schedule_events
             WHERE id = ? AND updated_at = ?
           )`,
      )
      .bind(
        now,
        actor.email,
        conventionId,
        expectedConventionUpdatedAt,
        eventId,
        now,
      ),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'schedule_event.updated', 'convention', ?, ?
         WHERE EXISTS (SELECT 1 FROM conventions WHERE id = ? AND updated_at = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        conventionId,
        `Updated “${parsed.data.title}” in ${workspace.convention.name}`,
        conventionId,
        now,
      ),
  ]);

  if (results[0]?.meta.changes !== 1) {
    redirect(`/conventions/${conventionId}?error=conflict`);
  }
  revalidatePath(`/conventions/${conventionId}`);
  revalidatePath("/overview");
  redirect(`/conventions/${conventionId}?saved=session`);
}

function publicIndex(snapshot: { sessions: unknown[] }) {
  const { sessions, ...metadata } = snapshot;
  return { ...metadata, sessionCount: sessions.length };
}

/** Same string as Cache-Tag on GET /v1/conventions in apps/api/src/app.ts. */
const CATALOG_INDEX_TAG = "catalog-index";

function catalogPurgeTags(
  conventionId: string,
  slug: string,
  previousSlug: string | null,
) {
  const tags = [CATALOG_INDEX_TAG, conventionId, slug];
  if (previousSlug && !tags.includes(previousSlug)) tags.push(previousSlug);
  return tags;
}

/**
 * Drops cached catalog responses after a publish or restore has committed.
 * A rate-limited purge returns success false; that is logged and the catalog
 * write still stands.
 */
async function purgePublishedCatalog(tags: readonly string[]) {
  const api = (await getAdminBindings())?.CATALOG_API;
  if (!api) {
    console.error(
      "Catalog cache purge skipped: the API service binding is missing.",
    );
    return;
  }
  try {
    const result = await api.purge(tags);
    if (!result.success) {
      console.error("Catalog cache purge was not accepted.", result.errors);
    }
  } catch (error) {
    console.error("Catalog cache purge failed.", error);
  }
}

export async function publishConvention(formData: FormData) {
  const actor = await requireConventionAccess(formString(formData, "id"));
  const id = actor.conventionId;
  const expectedUpdatedAt = Number(formString(formData, "updatedAt"));
  const expectedRevision = Number(formString(formData, "publishedRevision"));
  const summary = formString(formData, "summary");
  if (
    !Number.isFinite(expectedUpdatedAt) ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0 ||
    summary.length < 5 ||
    summary.length > 200
  ) {
    redirect(`/conventions/${id}?error=publish-invalid`);
  }

  const workspace = await getConventionWithSessions(id);
  if (!workspace) redirect("/conventions?error=missing");
  const convention = conventionInputSchema.safeParse({
    name: workspace.convention.name,
    acronym: workspace.convention.acronym,
    slug: workspace.convention.slug,
    city: workspace.convention.city,
    region: workspace.convention.region,
    country: workspace.convention.country,
    startsOn: workspace.convention.startsOn,
    endsOn: workspace.convention.endsOn,
    timezone: workspace.convention.timezone,
    venue: workspace.convention.venue,
    officialUrl: workspace.convention.officialUrl,
    availability: workspace.convention.availability,
    scheduleStatus: workspace.convention.scheduleStatus,
    sourceVerifiedAt: workspace.convention.sourceVerifiedAt,
  });
  const parsedSessions = workspace.sessions.map((session) =>
    scheduleEventInputSchema.safeParse(session),
  );
  const validSessions = parsedSessions.flatMap((session) =>
    session.success ? [session.data] : [],
  );
  const today = todayInTimezone(
    convention.success ? convention.data.timezone : "UTC",
  );
  const issues =
    convention.success && validSessions.length === workspace.sessions.length
      ? getPublicationIssues({
          convention: convention.data,
          sessions: validSessions,
          today,
        })
      : ["Review the convention and schedule fields before publishing."];
  if (
    !convention.success ||
    validSessions.length !== workspace.sessions.length ||
    issues.length
  ) {
    redirect(`/conventions/${id}?error=publish-validation`);
  }
  const database = await getCatalogDatabase();
  const previousRevision = await database
    .prepare(
      `SELECT snapshot_json, source_url, source_verified_at
         FROM convention_revisions
        WHERE convention_id = ? AND revision = ?`,
    )
    .bind(id, expectedRevision)
    .first<{
      snapshot_json: string;
      source_url: string;
      source_verified_at: string;
    }>();
  if (
    previousRevision &&
    samePublishedRevision({
      snapshotJson: previousRevision.snapshot_json,
      sourceUrl: previousRevision.source_url,
      sourceVerifiedAt: previousRevision.source_verified_at,
      nextSnapshotJson: JSON.stringify(
        buildPublicSnapshot({
          convention: workspace.convention,
          sessions: workspace.sessions,
          revision: expectedRevision,
        }),
      ),
      nextSourceUrl: workspace.convention.officialUrl,
      nextSourceVerifiedAt: workspace.convention.sourceVerifiedAt,
    })
  ) {
    redirect(`/conventions/${id}?error=no-changes`);
  }
  const nextRevision = expectedRevision + 1;
  const snapshot = buildPublicSnapshot({
    convention: workspace.convention,
    sessions: workspace.sessions,
    revision: nextRevision,
  });
  const revisionId = crypto.randomUUID();
  const now = nextTimestamp(expectedUpdatedAt);
  const releaseSlug = releasePublicSlug(database, {
    slug: snapshot.slug,
    conventionId: id,
    revisionId,
    actorEmail: actor.email,
    now,
    withinOrg: actor.via === "org" ? actor.orgId : null,
  });
  let results: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    results = await database.batch([
      database
        .prepare(
          `INSERT INTO convention_revisions (
          id, convention_id, revision, snapshot_json, index_json, source_url,
          source_verified_at, summary, actor_email, created_at
        ) SELECT ?, c.id, ?, ?, ?, c.official_url, c.source_verified_at, ?, ?, ?
          FROM conventions c
         WHERE c.id = ? AND c.updated_at = ?
           AND COALESCE(c.published_revision, 0) = ?
           AND ? = COALESCE(
             (SELECT MAX(revision) FROM convention_revisions WHERE convention_id = c.id),
             0
           )`,
        )
        .bind(
          revisionId,
          nextRevision,
          JSON.stringify(snapshot),
          JSON.stringify(publicIndex(snapshot)),
          summary,
          actor.email,
          now,
          id,
          expectedUpdatedAt,
          expectedRevision,
          expectedRevision,
        ),
      ...releaseSlug,
      database
        .prepare(
          `UPDATE conventions
         SET status = 'published', published_revision = ?, published_slug = ?, updated_by = ?, updated_at = ?
         WHERE id = ? AND updated_at = ? AND COALESCE(published_revision, 0) = ?
           AND EXISTS (SELECT 1 FROM convention_revisions WHERE id = ?)`,
        )
        .bind(
          nextRevision,
          snapshot.slug,
          actor.email,
          now,
          id,
          expectedUpdatedAt,
          expectedRevision,
          revisionId,
        ),
      database
        .prepare(
          `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'convention.published', 'convention', ?, ?
         WHERE EXISTS (
           SELECT 1 FROM conventions
           WHERE id = ? AND published_revision = ? AND updated_at = ?
         )`,
        )
        .bind(
          crypto.randomUUID(),
          actor.email,
          id,
          `Published ${workspace.convention.name} revision ${nextRevision}`,
          id,
          nextRevision,
          now,
        ),
    ]);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect(`/conventions/${id}?error=slug`);
    }
    throw error;
  }

  if (results[3]?.meta.changes !== 1) {
    redirect(`/conventions/${id}?error=conflict`);
  }
  await purgePublishedCatalog(
    catalogPurgeTags(id, snapshot.slug, workspace.convention.publishedSlug),
  );
  revalidatePath("/overview");
  revalidatePath("/conventions");
  revalidatePath(`/conventions/${id}`);
  redirect(`/conventions/${id}?published=${nextRevision}`);
}

/**
 * The revision is looked up by this con's id and number, never alone. When
 * org staff restore, the con keeps its current slug (see updateConvention):
 * the restored revision is published under it.
 */
export async function restoreRevision(formData: FormData) {
  const actor = await requireConventionAccess(formString(formData, "id"));
  const id = actor.conventionId;
  const targetRevision = Number(formString(formData, "revision"));
  const expectedUpdatedAt = Number(formString(formData, "updatedAt"));
  const expectedRevision = Number(formString(formData, "publishedRevision"));
  if (
    !Number.isInteger(targetRevision) ||
    targetRevision < 1 ||
    !Number.isFinite(expectedUpdatedAt) ||
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 1 ||
    targetRevision === expectedRevision
  ) {
    redirect(`/conventions/${id}?error=restore-invalid`);
  }

  const database = await getCatalogDatabase();
  const prior = await database
    .prepare(
      `SELECT revision, snapshot_json, source_url, source_verified_at
         FROM convention_revisions
        WHERE convention_id = ? AND revision = ?`,
    )
    .bind(id, targetRevision)
    .first<{
      revision: number;
      snapshot_json: string;
      source_url: string;
      source_verified_at: string;
    }>();
  if (!prior) redirect(`/conventions/${id}?error=restore-invalid`);

  let rawSnapshot: unknown;
  try {
    rawSnapshot = JSON.parse(prior.snapshot_json);
  } catch {
    redirect(`/conventions/${id}?error=restore-invalid`);
  }
  const snapshotResult = publicConventionSchema.safeParse(rawSnapshot);
  if (!snapshotResult.success || snapshotResult.data.id !== id) {
    redirect(`/conventions/${id}?error=restore-invalid`);
  }
  const snapshot = snapshotResult.data;
  const convention = conventionInputSchema.safeParse({
    name: snapshot.name,
    acronym: snapshot.acronym,
    slug: snapshot.slug,
    city: snapshot.city,
    region: snapshot.region,
    country: snapshot.country,
    startsOn: snapshot.startsOn,
    endsOn: snapshot.endsOn,
    timezone: snapshot.timezone,
    venue: snapshot.venue,
    officialUrl: prior.source_url,
    availability: snapshot.availability,
    scheduleStatus: snapshot.scheduleStatus,
    sourceVerifiedAt: prior.source_verified_at,
  });
  const parsedSessions = snapshot.sessions.map((session) =>
    scheduleEventInputSchema.safeParse(session),
  );
  const validSessions = parsedSessions.flatMap((session) =>
    session.success ? [session.data] : [],
  );
  const issues =
    convention.success && validSessions.length === snapshot.sessions.length
      ? getPublicationIssues({
          convention: convention.data,
          sessions: validSessions,
          today: todayInTimezone(convention.data.timezone),
        })
      : ["The saved revision cannot be restored because its data is invalid."];
  if (issues.length) redirect(`/conventions/${id}?error=restore-invalid`);
  if (!convention.success) redirect(`/conventions/${id}?error=restore-invalid`);

  const current = await database
    .prepare(
      `SELECT slug, listing_source, published_slug
         FROM conventions WHERE id = ?`,
    )
    .bind(id)
    .first<{
      slug: string;
      listing_source: "conpaws_staff" | "organizer";
      published_slug: string | null;
    }>();
  if (!current) redirect(`/conventions/${id}?error=restore-invalid`);
  const values =
    actor.via === "org"
      ? { ...convention.data, slug: current.slug }
      : convention.data;
  const slugTaken = await database
    .prepare("SELECT id FROM conventions WHERE slug = ? AND id <> ?")
    .bind(values.slug, id)
    .first();
  if (slugTaken) redirect(`/conventions/${id}?error=slug`);

  const nextRevision = expectedRevision + 1;
  const revisionId = crypto.randomUUID();
  const now = nextTimestamp(expectedUpdatedAt);
  const restoredSnapshot = {
    ...snapshot,
    slug: values.slug,
    revision: nextRevision,
    providedBy: current.listing_source,
    officialUrl: prior.source_url,
  };
  const releaseSlug = releasePublicSlug(database, {
    slug: values.slug,
    conventionId: id,
    revisionId,
    actorEmail: actor.email,
    now,
    withinOrg: actor.via === "org" ? actor.orgId : null,
  });
  const statements = [
    database
      .prepare(
        `INSERT INTO convention_revisions (
           id, convention_id, revision, snapshot_json, index_json, source_url,
           source_verified_at, summary, actor_email, created_at
         ) SELECT ?, c.id, ?, ?, ?, ?, ?, ?, ?, ?
           FROM conventions c
          WHERE c.id = ? AND c.updated_at = ?
            AND COALESCE(c.published_revision, 0) = ?
            AND ? = COALESCE(
              (SELECT MAX(revision) FROM convention_revisions WHERE convention_id = c.id),
              0
            )
            AND EXISTS (
              SELECT 1 FROM convention_revisions
               WHERE convention_id = c.id AND revision = ?
            )`,
      )
      .bind(
        revisionId,
        nextRevision,
        JSON.stringify(restoredSnapshot),
        JSON.stringify(publicIndex(restoredSnapshot)),
        prior.source_url,
        prior.source_verified_at,
        `Restored revision v${targetRevision}`,
        actor.email,
        now,
        id,
        expectedUpdatedAt,
        expectedRevision,
        expectedRevision,
        targetRevision,
      ),
    ...releaseSlug,
    database
      .prepare(
        `UPDATE conventions SET
           slug = ?, name = ?, acronym = ?, city = ?, region = ?, country = ?,
           starts_on = ?, ends_on = ?, timezone = ?, venue = ?, official_url = ?,
           availability = ?, schedule_status = ?, source_verified_at = ?,
           status = 'published', published_revision = ?, published_slug = ?, updated_by = ?, updated_at = ?
         WHERE id = ? AND updated_at = ? AND COALESCE(published_revision, 0) = ?
           AND EXISTS (SELECT 1 FROM convention_revisions WHERE id = ?)`,
      )
      .bind(
        values.slug,
        values.name,
        values.acronym,
        values.city,
        values.region,
        values.country,
        values.startsOn,
        values.endsOn,
        values.timezone,
        values.venue,
        values.officialUrl,
        values.availability,
        values.scheduleStatus,
        values.sourceVerifiedAt,
        nextRevision,
        values.slug,
        actor.email,
        now,
        id,
        expectedUpdatedAt,
        expectedRevision,
        revisionId,
      ),
    database
      .prepare(
        `DELETE FROM schedule_events WHERE convention_id = ?
         AND EXISTS (SELECT 1 FROM conventions
           WHERE id = ? AND published_revision = ? AND updated_at = ?)`,
      )
      .bind(id, id, nextRevision, now),
    ...snapshot.sessions.map((session) =>
      database
        .prepare(
          `INSERT INTO schedule_events (
             id, convention_id, title, description, room, starts_at, ends_at,
             status, updated_by, updated_at
           ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
             FROM conventions WHERE id = ? AND published_revision = ? AND updated_at = ?`,
        )
        .bind(
          session.id,
          id,
          session.title,
          session.description,
          session.room,
          session.startsAt,
          session.endsAt,
          session.status,
          actor.email,
          now,
          id,
          nextRevision,
          now,
        ),
    ),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'convention.restored', 'convention', ?, ?
          WHERE EXISTS (SELECT 1 FROM conventions
             WHERE id = ? AND published_revision = ? AND updated_at = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        id,
        `Restored ${snapshot.name} from revision v${targetRevision} as v${nextRevision}`,
        id,
        nextRevision,
        now,
      ),
  ];
  let results: Awaited<ReturnType<D1Database["batch"]>>;
  try {
    results = await database.batch(statements);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect(`/conventions/${id}?error=slug`);
    }
    throw error;
  }
  if (results[3]?.meta.changes !== 1) {
    redirect(`/conventions/${id}?error=restore-conflict`);
  }
  await purgePublishedCatalog(
    catalogPurgeTags(id, values.slug, current.published_slug),
  );
  revalidatePath("/overview");
  revalidatePath("/conventions");
  revalidatePath(`/conventions/${id}`);
  redirect(`/conventions/${id}?restored=${nextRevision}`);
}

/**
 * Emails an invite. Returns whether Email Service accepted it. The link puts
 * the address after `#`, so opening it never sends the address to the
 * Worker or its request logs.
 */
async function sendInvite(input: {
  email: string;
  role: "owner" | "editor";
  invitedBy: string;
  expiresAt: number;
}) {
  const env = await getAdminBindings();
  const base = await adminPublicUrl();
  return sendAdminEmail(
    env,
    inviteEmail({
      to: input.email,
      role: input.role,
      invitedBy: input.invitedBy,
      expiresAt: input.expiresAt,
      signInUrl: base
        ? `${base}/sign-in#email=${encodeURIComponent(input.email)}`
        : null,
    }),
  );
}

/**
 * Invites someone by email. They become a member the first time they sign in
 * with a code, with the role chosen here. Inviting an address again renews
 * the invite and updates its role. Members are managed in the list instead,
 * so an invite can never re-enable a disabled account.
 */
export async function inviteAdmin(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: "/team" });
  const parsed = memberInputSchema.safeParse({
    email: formString(formData, "email"),
    role: formString(formData, "role"),
  });
  if (!parsed.success) redirect("/team?error=invalid");
  const { email, role } = parsed.data;

  const database = await getCatalogDatabase();
  const now = Date.now();
  const expiresAt = now + SIGN_IN_POLICY.inviteLifetimeMs;
  const [saved] = await database.batch([
    database
      .prepare(
        `INSERT INTO admin_invites (email, role, invited_by, created_at, expires_at)
         SELECT ?1, ?2, ?3, ?4, ?5
         WHERE NOT EXISTS (SELECT 1 FROM admin_members WHERE email = ?1)
         ON CONFLICT(email) DO UPDATE SET
           role = excluded.role,
           invited_by = excluded.invited_by,
           created_at = excluded.created_at,
           expires_at = excluded.expires_at`,
      )
      .bind(email, role, actor.email, now, expiresAt),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'admin.invited', 'admin_invite', ?3, ?4 WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        email,
        `Invited ${email} as ${role}`,
      ),
  ]);
  if (saved?.meta.changes !== 1) redirect("/team?error=member");

  const sent = await sendInvite({
    email,
    role,
    invitedBy: actor.displayName ?? "A ConPaws admin",
    expiresAt,
  });
  revalidatePath("/team");
  redirect(sent ? "/team?saved=invite" : "/team?saved=invite-unsent");
}

/**
 * Renews an invite for another seven days and emails it again. Like
 * inviteAdmin, it refuses an address that is already a member: such an
 * invite could only be dropped at their next sign-in, not change their role.
 */
export async function resendAdminInvite(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: "/team" });
  const parsed = adminEmailAddress.safeParse(formString(formData, "email"));
  if (!parsed.success) redirect("/team?error=invalid");
  const email = parsed.data;

  const database = await getCatalogDatabase();
  const now = Date.now();
  const expiresAt = now + SIGN_IN_POLICY.inviteLifetimeMs;
  const invite = await database
    .prepare(
      `UPDATE admin_invites
       SET invited_by = ?2, created_at = ?3, expires_at = ?4
       WHERE email = ?1
         AND NOT EXISTS (SELECT 1 FROM admin_members WHERE email = ?1)
       RETURNING role`,
    )
    .bind(email, actor.email, now, expiresAt)
    .first<{ role: "owner" | "editor" }>();
  if (!invite) {
    const member = await database
      .prepare("SELECT 1 AS member FROM admin_members WHERE email = ?1")
      .bind(email)
      .first();
    redirect(member ? "/team?error=member" : "/team?error=invite-missing");
  }
  await auditStatement(database, {
    actor: actor.email,
    action: "admin.invite-resent",
    resourceType: "admin_invite",
    resourceId: email,
    summary: `Sent ${email} a new invite`,
  }).run();

  const sent = await sendInvite({
    email,
    role: invite.role,
    invitedBy: actor.displayName ?? "A ConPaws admin",
    expiresAt,
  });
  revalidatePath("/team");
  redirect(sent ? "/team?saved=invite" : "/team?saved=invite-unsent");
}

/** Withdraws an invite. Any code already sent for it stops working too. */
export async function revokeAdminInvite(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: "/team" });
  const email = formString(formData, "email").toLowerCase();
  if (!email) redirect("/team?error=invalid");

  const database = await getCatalogDatabase();
  const now = Date.now();
  await database.batch([
    database.prepare("DELETE FROM admin_invites WHERE email = ?1").bind(email),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?1, ?2, 'admin.invite-revoked', 'admin_invite', ?3, ?4 WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        email,
        `Withdrew the invite for ${email}`,
      ),
    database
      .prepare(
        `UPDATE admin_sign_in_codes SET consumed_at = ?1
         WHERE email = ?2 AND consumed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM admin_members WHERE email = ?2)`,
      )
      .bind(now, email),
  ]);
  revalidatePath("/team");
  redirect("/team?saved=revoked");
}

/**
 * Sets a platform role and access. `member` (outside org staff) is allowed
 * so the owner can disable org staff or take platform rights away; their
 * org roles are managed per org.
 *
 * Platform staff never hold org roles, so a `member` who is still on an org
 * team cannot be made owner or editor: their team would keep listing them
 * while their activity turned into "ConPaws staff", and an org's only org
 * owner would leave it with nobody to run the team. They are removed from
 * their orgs first.
 */
export async function updateAdminRole(formData: FormData) {
  const actor = await requireAdmin("owner", { confirmAt: "/team" });
  const email = formString(formData, "email").toLowerCase();
  const role = formString(formData, "role");
  const status = formString(formData, "status");
  if (
    !email ||
    (role !== "owner" && role !== "editor" && role !== "member") ||
    (status !== "active" && status !== "disabled")
  ) {
    redirect("/team?error=invalid");
  }
  if (email === actor.email && (role !== "owner" || status !== "active")) {
    redirect("/team?error=self");
  }

  const database = await getCatalogDatabase();
  const result = await database.batch([
    database
      .prepare(
        `UPDATE admin_members
         SET role = ?1, status = ?2
         WHERE email = ?3
           AND ${ADMIN_ROLE_SQL}
           AND (
             role != 'owner'
             OR status != 'active'
             OR (?1 = 'owner' AND ?2 = 'active')
             OR (SELECT COUNT(*) FROM admin_members WHERE role = 'owner' AND status = 'active') > 1
           )
           AND NOT (
             role = 'member' AND ?1 != 'member'
             AND EXISTS (SELECT 1 FROM org_members WHERE member_email = ?3)
           )`,
      )
      .bind(role, status, email),
    database
      .prepare(
        `INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary)
         SELECT ?, ?, 'admin.role-updated', 'admin_member', ?, ? WHERE changes() = 1`,
      )
      .bind(
        crypto.randomUUID(),
        actor.email,
        email,
        `Set ${email} to ${status} ${role}`,
      ),
    // Turning someone off signs them out everywhere at once, rather than
    // leaving a session that is refused on each request.
    database
      .prepare(
        `DELETE FROM admin_sessions
         WHERE email = ?1
           AND EXISTS (SELECT 1 FROM admin_members WHERE email = ?1 AND status = 'disabled')`,
      )
      .bind(email),
    database
      .prepare(
        `UPDATE admin_sign_in_codes SET consumed_at = ?2
         WHERE email = ?1 AND consumed_at IS NULL
           AND EXISTS (SELECT 1 FROM admin_members WHERE email = ?1 AND status = 'disabled')`,
      )
      .bind(email, Date.now()),
  ]);
  if (result[0]?.meta.changes !== 1) {
    const row = await database
      .prepare("SELECT role FROM admin_members WHERE email = ?")
      .bind(email)
      .first<{ role: string }>();
    if (row && !isAdminRole(row.role)) redirect("/team?error=unknown-role");
    const onOrgTeam =
      role !== "member" &&
      (await database
        .prepare(
          `SELECT 1 AS found FROM admin_members
           WHERE email = ?1 AND role = 'member'
             AND EXISTS (SELECT 1 FROM org_members WHERE member_email = ?1)`,
        )
        .bind(email)
        .first());
    redirect(onOrgTeam ? "/team?error=org-member" : "/team?error=last-owner");
  }
  revalidatePath("/team");
  redirect("/team?saved=role");
}
