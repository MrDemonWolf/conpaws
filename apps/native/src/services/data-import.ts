import { useMutation, useQueryClient } from "@tanstack/react-query";
import { eq } from "drizzle-orm";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { db } from "@/db";
import { nextEventUpdatedAt } from "@/db/repositories/events";
import {
  type Convention,
  type ConventionEvent,
  conventionEvents,
  conventions,
} from "@/db/schema";
import { MAX_BACKUP_BYTES, MAX_BACKUP_ROWS } from "@/lib/backup-limits";
import { catalogProvidedBy } from "@/lib/catalog/types";
import { isValidTimeZone } from "@/lib/convention-time";
import { setScheduleAllCategories } from "@/lib/schedule-refresh-storage";
import { resolveScheduleUrl } from "@/lib/schedule-url";

export { MAX_BACKUP_BYTES, MAX_BACKUP_ROWS } from "@/lib/backup-limits";

import { reportError } from "@/lib/error-reporting";

/** Longest accepted value for descriptive fields and URLs. */
const MAX_FIELD_CHARS = 1_000;
const MAX_ID_CHARS = 128;
const ROUTE_SAFE_ID = /^[A-Za-z0-9_-]+$/;

/** Longest accepted event description. */
const MAX_DESCRIPTION_CHARS = 50_000;

// Dates outside this window are not a convention schedule, they are a corrupt
// or hand-edited file. The narrow window also keeps `new Date(...)` away from
// the values date-fns and Intl refuse to format.
const MIN_INSTANT_MS = Date.UTC(1900, 0, 1);
const MAX_INSTANT_MS = Date.UTC(2200, 0, 1);

const CONVENTION_STATUSES = ["upcoming", "active", "ended"] as const;
const AGE_RATINGS = ["all-ages", "teen", "mature", "adult"] as const;
const FEED_STATUSES = ["cancelled", "removed"] as const;

/**
 * Why an import produced nothing. `cancelled` is not a failure: the user
 * closed the file picker and the UI should say nothing at all.
 */
export type ImportErrorCode =
  | "cancelled"
  | "file-too-large"
  | "unreadable"
  | "invalid-json"
  | "not-an-object"
  | "unsupported-version"
  | "not-conpaws"
  | "missing-data"
  | "malformed-data"
  | "too-many-rows"
  | "device-limit"
  | "write-failed";

export interface ImportErrorDetail {
  /** Size of the picked file, for `file-too-large`. */
  bytes?: number;
  /** The ceiling that was passed, for size and row-limit failures. */
  limit?: number;
  /** Combined row count that exceeded a file or device limit. */
  rows?: number;
}

export interface ImportFailure {
  ok: false;
  code: ImportErrorCode;
  detail?: ImportErrorDetail;
}

/** Why a single row inside an otherwise valid backup was not written. */
export type ImportSkipReason =
  | "duplicate"
  | "orphan"
  | "malformed"
  | "invalid-date";

export interface ImportSuccess {
  ok: true;
  conventionsAdded: number;
  eventsAdded: number;
  /** Rows the file carried that were not written. Equals the sum of `reasons`. */
  skipped: number;
  /** Skip count per reason. Every key is always present, zero when unused. */
  reasons: Record<ImportSkipReason, number>;
}

export type ImportOutcome = ImportSuccess | ImportFailure;

/** A backup that passed envelope validation. Rows are still untrusted. */
export interface BackupEnvelope {
  conventions: unknown[];
  events: unknown[];
}

export interface BackupPreview {
  ok: true;
  envelope: BackupEnvelope;
  conventionCount: number;
  eventCount: number;
}

export type BackupPickOutcome = BackupPreview | ImportFailure;

function fail(
  code: ImportErrorCode,
  detail?: ImportErrorDetail,
): ImportFailure {
  return detail ? { ok: false, code, detail } : { ok: false, code };
}

function emptyReasons(): Record<ImportSkipReason, number> {
  return { duplicate: 0, orphan: 0, malformed: 0, "invalid-date": 0 };
}

/**
 * Checks the envelope only. Every row inside is still arbitrary JSON at this
 * point; `planDataImport` is what decides whether any of it may be written.
 */
export function validateImportFile(payload: unknown): BackupPickOutcome {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return fail("not-an-object");
  }

  const obj = payload as Record<string, unknown>;

  if (obj.version !== 1) return fail("unsupported-version");
  if (obj.app !== "ConPaws") return fail("not-conpaws");
  if (typeof obj.data !== "object" || obj.data === null) {
    return fail("missing-data");
  }

  const data = obj.data as Record<string, unknown>;
  if (!Array.isArray(data.conventions) || !Array.isArray(data.events)) {
    return fail("malformed-data");
  }

  const rows = data.conventions.length + data.events.length;
  if (rows > MAX_BACKUP_ROWS) {
    return fail("too-many-rows", { rows, limit: MAX_BACKUP_ROWS });
  }

  return {
    ok: true,
    envelope: { conventions: data.conventions, events: data.events },
    conventionCount: data.conventions.length,
    eventCount: data.events.length,
  };
}

/**
 * `JSON.parse` produces own `__proto__`, `constructor` and `prototype` keys
 * verbatim, so a row is read field by field through this rather than spread.
 * Nothing the file names outside the column lists below can reach an insert.
 */
function ownString(row: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(row, key) ? row[key] : undefined;
}

function requiredString(
  row: Record<string, unknown>,
  key: string,
  maxChars = MAX_FIELD_CHARS,
): string | null {
  const value = ownString(row, key);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxChars) return null;
  return trimmed;
}

/** IDs become Expo Router path segments and native notification identifiers. */
function requiredId(row: Record<string, unknown>, key: string): string | null {
  const value = requiredString(row, key, MAX_ID_CHARS);
  return value && ROUTE_SAFE_ID.test(value) ? value : null;
}

/**
 * Returns `undefined` for a value that is present but the wrong type, so a
 * caller can tell "the file said null" from "the file said something absurd".
 */
function optionalString(
  row: Record<string, unknown>,
  key: string,
  maxChars = MAX_FIELD_CHARS,
): string | null | undefined {
  const value = ownString(row, key);
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  if (value.length > maxChars) return undefined;
  return value;
}

function optionalBoolean(row: Record<string, unknown>, key: string): boolean {
  return ownString(row, key) === true;
}

function isUsableInstant(value: string): boolean {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms >= MIN_INSTANT_MS && ms < MAX_INSTANT_MS;
}

function timestampOrNow(
  row: Record<string, unknown>,
  key: string,
  now: string,
): string {
  const value = ownString(row, key);
  return typeof value === "string" && isUsableInstant(value) ? value : now;
}

function oneOf<T extends string>(
  row: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T | null {
  const value = ownString(row, key);
  return typeof value === "string" &&
    (allowed as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

type RowResult<T> = { row: T } | { reason: ImportSkipReason };

export function validateConventionRow(
  candidate: unknown,
  now: string,
): RowResult<Convention> {
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    Array.isArray(candidate)
  ) {
    return { reason: "malformed" };
  }
  const row = candidate as Record<string, unknown>;

  const id = requiredId(row, "id");
  const name = requiredString(row, "name");
  if (!id || !name) return { reason: "malformed" };

  const location = optionalString(row, "location");
  const rawIcalUrl = optionalString(row, "icalUrl");
  const catalogSlug = optionalString(row, "catalogSlug");
  const rawCatalogRevision = ownString(row, "catalogRevision");
  const catalogRevision =
    rawCatalogRevision === undefined || rawCatalogRevision === null
      ? null
      : typeof rawCatalogRevision === "number" &&
          Number.isInteger(rawCatalogRevision) &&
          rawCatalogRevision > 0
        ? rawCatalogRevision
        : undefined;
  if (
    location === undefined ||
    rawIcalUrl === undefined ||
    catalogSlug === undefined ||
    catalogRevision === undefined
  ) {
    return { reason: "malformed" };
  }

  let icalUrl = rawIcalUrl;
  if (icalUrl !== null) {
    try {
      // Backup files are untrusted too; apply the same HTTPS and host policy as interactive imports.
      icalUrl = resolveScheduleUrl(icalUrl).canonicalUrl;
    } catch {
      return { reason: "malformed" };
    }
    if (icalUrl.length > MAX_FIELD_CHARS) return { reason: "malformed" };
  }

  const startDate = requiredString(row, "startDate");
  const endDate = requiredString(row, "endDate");
  if (!startDate || !endDate) return { reason: "malformed" };
  if (!isUsableInstant(startDate) || !isUsableInstant(endDate)) {
    return { reason: "invalid-date" };
  }

  const archivedAt = optionalString(row, "archivedAt");
  if (archivedAt === undefined) return { reason: "malformed" };
  if (archivedAt !== null && !isUsableInstant(archivedAt)) {
    return { reason: "invalid-date" };
  }

  const timeZone = optionalString(row, "timeZone");

  return {
    row: {
      id,
      name,
      startDate,
      endDate,
      // The drizzle `enum` is a compile-time narrowing with no CHECK behind it,
      // so an out-of-set status has to be caught here or it persists.
      status: oneOf(row, "status", CONVENTION_STATUSES) ?? "upcoming",
      timeZone: timeZone && isValidTimeZone(timeZone) ? timeZone : null,
      location,
      archivedAt,
      icalUrl,
      catalogSlug,
      catalogRevision,
      providedBy: catalogProvidedBy(row.providedBy),
      officialUrl:
        typeof row.officialUrl === "string" &&
        /^https:\/\//i.test(row.officialUrl)
          ? row.officialUrl
          : null,
      createdAt: timestampOrNow(row, "createdAt", now),
      updatedAt: timestampOrNow(row, "updatedAt", now),
    },
  };
}

export function validateEventRow(
  candidate: unknown,
  now: string,
): RowResult<ConventionEvent> {
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    Array.isArray(candidate)
  ) {
    return { reason: "malformed" };
  }
  const row = candidate as Record<string, unknown>;

  const id = requiredId(row, "id");
  const conventionId = requiredId(row, "conventionId");
  const title = requiredString(row, "title");
  if (!id || !conventionId || !title) return { reason: "malformed" };

  const description = optionalString(row, "description", MAX_DESCRIPTION_CHARS);
  const location = optionalString(row, "location");
  const room = optionalString(row, "room");
  const category = optionalString(row, "category");
  const type = optionalString(row, "type");
  const sourceUid = optionalString(row, "sourceUid");
  const sourceUrl = optionalString(row, "sourceUrl");
  if (
    description === undefined ||
    location === undefined ||
    room === undefined ||
    category === undefined ||
    type === undefined ||
    sourceUid === undefined ||
    sourceUrl === undefined
  ) {
    return { reason: "malformed" };
  }

  const startTime = requiredString(row, "startTime");
  if (!startTime) return { reason: "malformed" };
  // The convention screen formats both of these with date-fns and Intl, which
  // throw on an unparseable value. A row that gets through here breaks that
  // screen on every launch and there is no in-app way to delete it.
  if (!isUsableInstant(startTime)) return { reason: "invalid-date" };

  const endTime = optionalString(row, "endTime");
  if (endTime === undefined) return { reason: "malformed" };
  if (endTime !== null && !isUsableInstant(endTime)) {
    return { reason: "invalid-date" };
  }

  const visitStartTime = optionalString(row, "visitStartTime");
  const visitEndTime = optionalString(row, "visitEndTime");
  if (visitStartTime === undefined || visitEndTime === undefined)
    return { reason: "malformed" };
  if (
    (visitStartTime !== null || visitEndTime !== null) &&
    (!visitStartTime ||
      !visitEndTime ||
      !isUsableInstant(visitStartTime) ||
      !isUsableInstant(visitEndTime) ||
      Date.parse(visitEndTime) <= Date.parse(visitStartTime))
  )
    return { reason: "invalid-date" };

  return {
    row: {
      id,
      conventionId,
      title,
      description,
      startTime,
      endTime,
      location,
      room,
      category,
      type,
      isInSchedule: optionalBoolean(row, "isInSchedule"),
      visitStartTime: visitStartTime
        ? new Date(visitStartTime).toISOString()
        : null,
      visitEndTime: visitEndTime ? new Date(visitEndTime).toISOString() : null,
      // A restored reminder must be explicitly re-enabled so the OS schedule
      // matches SQLite.
      reminderMinutes: null,
      sourceUid,
      sourceUrl,
      isAgeRestricted: optionalBoolean(row, "isAgeRestricted"),
      ageRating: oneOf(row, "ageRating", AGE_RATINGS),
      // Restored as-is. A backup taken while an event was marked should come
      // back marked; the next successful import of that feed clears it, which
      // is the same way the mark clears anywhere else.
      feedStatus: oneOf(row, "feedStatus", FEED_STATUSES),
      contentWarning: optionalBoolean(row, "contentWarning"),
      createdAt: timestampOrNow(row, "createdAt", now),
      updatedAt: timestampOrNow(row, "updatedAt", now),
    },
  };
}

/** The saved state of an event already on this device. */
export interface ExistingEventSchedule {
  id: string;
  sourceUid: string | null;
  isInSchedule: boolean;
  visitStartTime: string | null;
  visitEndTime: string | null;
}

/**
 * Catalog conventions already on this device. Convention ids are random, so a
 * copy downloaded again from Find has a different id from the one in a backup,
 * and only the slug says they are the same convention.
 */
export interface ExistingCatalogCopies {
  /** The device's convention for each catalog slug. */
  conventionIdBySlug: ReadonlyMap<string, string>;
  /**
   * The catalog revision that convention holds. A slug missing here counts
   * as an unknown revision; see `isLaterRevision`.
   */
  catalogRevisionBySlug?: ReadonlyMap<string, number | null>;
  /** That convention's events, read only when a backup row merges into it. */
  eventsOf?: (conventionId: string) => readonly ExistingEventSchedule[];
}

/** A star or visit the backup adds to an event already on the device. */
export interface EventScheduleUpdate {
  id: string;
  isInSchedule?: true;
  visitStartTime?: string;
  visitEndTime?: string;
}

export interface DataImportPlan {
  conventions: Convention[];
  events: ConventionEvent[];
  /** Saved state carried onto events already on the device. */
  eventUpdates: EventScheduleUpdate[];
  /** Catalog conventions this restore adds or merges into. */
  catalogConventionIds: string[];
  result: ImportSuccess;
}

type SavedState = Pick<
  ConventionEvent,
  "isInSchedule" | "visitStartTime" | "visitEndTime"
>;

/** What `from` adds to `into`. A restore never unsaves or replaces a visit. */
function savedStateToCarry(
  into: SavedState,
  from: SavedState,
): Omit<EventScheduleUpdate, "id"> {
  const patch: Omit<EventScheduleUpdate, "id"> = {};
  if (from.isInSchedule && !into.isInSchedule) patch.isInSchedule = true;
  if (
    from.visitStartTime &&
    from.visitEndTime &&
    !into.visitStartTime &&
    !into.visitEndTime
  ) {
    patch.visitStartTime = from.visitStartTime;
    patch.visitEndTime = from.visitEndTime;
  }
  return patch;
}

/**
 * Whether a backup copy of a catalog convention holds a later revision than
 * the copy it merges into. Only then can a panel the owner lacks be one the
 * catalog added since. A catalog download takes every session, so at the same
 * or an earlier revision the owner's catalog had dropped it. An unknown
 * revision proves nothing; the next catalog refresh re-adds any panel the
 * catalog still lists.
 */
function isLaterRevision(
  copy: number | null,
  owner: number | null | undefined,
): boolean {
  return copy !== null && owner != null && copy > owner;
}

export function planDataImport(
  envelope: BackupEnvelope,
  existingConventionIds: ReadonlySet<string>,
  existingEventIds: ReadonlySet<string>,
  now: string = new Date().toISOString(),
  existingCatalog: ExistingCatalogCopies = { conventionIdBySlug: new Map() },
): DataImportPlan {
  const knownConventionIds = new Set(existingConventionIds);
  const knownEventIds = new Set(existingEventIds);
  const conventionsToInsert: Convention[] = [];
  const eventsToInsert: ConventionEvent[] = [];
  const reasons = emptyReasons();
  // Where every copy of a catalog slug lands: the device's convention, else
  // the first one in this file.
  const catalogOwners = new Map(existingCatalog.conventionIdBySlug);
  const ownerRevisions = new Map(existingCatalog.catalogRevisionBySlug);
  // A backup convention that is another copy of one of those, its owner, and
  // whether the copy holds a later catalog revision than the owner.
  const mergedInto = new Map<string, { owner: string; later: boolean }>();
  const catalogConventionIds = new Set<string>();

  for (const candidate of envelope.conventions) {
    const validated = validateConventionRow(candidate, now);
    if ("reason" in validated) {
      reasons[validated.reason]++;
      continue;
    }
    const { row } = validated;
    if (knownConventionIds.has(row.id)) {
      reasons.duplicate++;
      continue;
    }
    knownConventionIds.add(row.id);
    if (row.catalogSlug) {
      const owner = catalogOwners.get(row.catalogSlug);
      catalogConventionIds.add(owner ?? row.id);
      if (owner !== undefined) {
        reasons.duplicate++;
        mergedInto.set(row.id, {
          owner,
          later: isLaterRevision(
            row.catalogRevision,
            ownerRevisions.get(row.catalogSlug),
          ),
        });
        continue;
      }
      catalogOwners.set(row.catalogSlug, row.id);
      ownerRevisions.set(row.catalogSlug, row.catalogRevision);
    }
    conventionsToInsert.push(row);
  }

  const mergedEvents: { row: ConventionEvent; fromLaterCopy: boolean }[] = [];
  for (const candidate of envelope.events) {
    const validated = validateEventRow(candidate, now);
    if ("reason" in validated) {
      reasons[validated.reason]++;
      continue;
    }
    const { row } = validated;
    if (knownEventIds.has(row.id)) {
      reasons.duplicate++;
      continue;
    }
    if (!knownConventionIds.has(row.conventionId)) {
      reasons.orphan++;
      continue;
    }
    knownEventIds.add(row.id);
    const merge = mergedInto.get(row.conventionId);
    if (merge === undefined) eventsToInsert.push(row);
    else
      mergedEvents.push({
        row: { ...row, conventionId: merge.owner },
        fromLaterCopy: merge.later,
      });
  }

  // Merged once every other row is planned, so a copy's events find the
  // owner's in whatever order the file lists them. A match keeps the owner's
  // row and only gains the backup's star or visit.
  type MergeTarget = { state: SavedState; deviceId?: string };
  const owners = new Set([...mergedInto.values()].map(({ owner }) => owner));
  const targetsByOwner = new Map<string, Map<string, MergeTarget>>();
  for (const owner of owners) {
    const targets = new Map<string, MergeTarget>();
    for (const event of existingCatalog.eventsOf?.(owner) ?? []) {
      if (event.sourceUid)
        targets.set(event.sourceUid, {
          state: { ...event },
          deviceId: event.id,
        });
    }
    targetsByOwner.set(owner, targets);
  }
  for (const row of eventsToInsert) {
    const targets = targetsByOwner.get(row.conventionId);
    if (targets && row.sourceUid && !targets.has(row.sourceUid))
      targets.set(row.sourceUid, { state: row });
  }

  const eventUpdates = new Map<string, EventScheduleUpdate>();
  for (const { row, fromLaterCopy } of mergedEvents) {
    const targets = targetsByOwner.get(row.conventionId);
    const target = row.sourceUid ? targets?.get(row.sourceUid) : undefined;
    if (!target) {
      // A catalog panel the owner's revision dropped. Restored live, it would
      // stay until the catalog's next revision, which would then count it as
      // a removal. A saved one comes back as the tombstone a catalog refresh
      // leaves; an unsaved one is left out, as the refresh leaves it out.
      const dropped = Boolean(row.sourceUid) && !fromLaterCopy;
      if (dropped && !row.isInSchedule) {
        reasons.duplicate++;
        continue;
      }
      const restored: ConventionEvent = dropped
        ? { ...row, feedStatus: row.feedStatus ?? "removed" }
        : row;
      eventsToInsert.push(restored);
      if (targets && restored.sourceUid)
        targets.set(restored.sourceUid, { state: restored });
      continue;
    }
    reasons.duplicate++;
    const patch = savedStateToCarry(target.state, row);
    if (Object.keys(patch).length === 0) continue;
    Object.assign(target.state, patch);
    if (target.deviceId !== undefined) {
      eventUpdates.set(target.deviceId, {
        ...eventUpdates.get(target.deviceId),
        id: target.deviceId,
        ...patch,
      });
    }
  }

  const skipped = Object.values(reasons).reduce((sum, n) => sum + n, 0);

  return {
    conventions: conventionsToInsert,
    events: eventsToInsert,
    eventUpdates: [...eventUpdates.values()],
    catalogConventionIds: [...catalogConventionIds],
    result: {
      ok: true,
      conventionsAdded: conventionsToInsert.length,
      eventsAdded: eventsToInsert.length,
      skipped,
      reasons,
    },
  };
}

/**
 * Splits rows so no single statement approaches SQLite's bound-parameter
 * ceiling. 900 is well under the lowest limit any expo-sqlite build ships with.
 */
export function chunkRows<T>(rows: readonly T[], columns: number): T[][] {
  const size = Math.max(1, Math.floor(900 / Math.max(1, columns)));
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += size) {
    chunks.push(rows.slice(i, i + size));
  }
  return chunks;
}

const CONVENTION_COLUMNS = 14;
const EVENT_COLUMNS = 24;

/**
 * Each slug's earliest-created convention, the same row `getByCatalogSlug`
 * returns, so a restore merges into the copy that Find keeps updating, and
 * the catalog revision that copy holds.
 */
function earliestCopyBySlug(
  rows: readonly Pick<
    Convention,
    "id" | "catalogSlug" | "catalogRevision" | "createdAt"
  >[],
): Omit<ExistingCatalogCopies, "eventsOf"> {
  const earliest = new Map<
    string,
    Pick<Convention, "id" | "catalogRevision" | "createdAt">
  >();
  for (const { id, catalogSlug, catalogRevision, createdAt } of rows) {
    if (!catalogSlug) continue;
    const current = earliest.get(catalogSlug);
    if (
      !current ||
      createdAt < current.createdAt ||
      (createdAt === current.createdAt && id < current.id)
    ) {
      earliest.set(catalogSlug, { id, catalogRevision, createdAt });
    }
  }
  const copies = [...earliest];
  return {
    conventionIdBySlug: new Map(copies.map(([slug, { id }]) => [slug, id])),
    catalogRevisionBySlug: new Map(
      copies.map(([slug, { catalogRevision }]) => [slug, catalogRevision]),
    ),
  };
}

export async function importData(
  envelope: BackupEnvelope,
): Promise<ImportOutcome> {
  let catalogConventionIds: string[] = [];
  let outcome: ImportOutcome;
  try {
    outcome = db.transaction((tx) => {
      const existingConventions = tx
        .select({
          id: conventions.id,
          catalogSlug: conventions.catalogSlug,
          catalogRevision: conventions.catalogRevision,
          createdAt: conventions.createdAt,
        })
        .from(conventions)
        .limit(MAX_BACKUP_ROWS + 1)
        .all();
      const existingConventionIds = new Set(
        existingConventions.map((row) => row.id),
      );
      if (existingConventionIds.size > MAX_BACKUP_ROWS) {
        return fail("device-limit", {
          rows: existingConventionIds.size,
          limit: MAX_BACKUP_ROWS,
        });
      }
      const existingEventIds = new Set(
        tx
          .select({ id: conventionEvents.id })
          .from(conventionEvents)
          .limit(MAX_BACKUP_ROWS - existingConventionIds.size + 1)
          .all()
          .map((row) => row.id),
      );
      const existingRows = existingConventionIds.size + existingEventIds.size;
      if (existingRows > MAX_BACKUP_ROWS) {
        return fail("device-limit", {
          rows: existingRows,
          limit: MAX_BACKUP_ROWS,
        });
      }
      const now = new Date().toISOString();
      const plan = planDataImport(
        envelope,
        existingConventionIds,
        existingEventIds,
        now,
        {
          ...earliestCopyBySlug(existingConventions),
          eventsOf: (conventionId) =>
            tx
              .select({
                id: conventionEvents.id,
                sourceUid: conventionEvents.sourceUid,
                isInSchedule: conventionEvents.isInSchedule,
                visitStartTime: conventionEvents.visitStartTime,
                visitEndTime: conventionEvents.visitEndTime,
              })
              .from(conventionEvents)
              .where(eq(conventionEvents.conventionId, conventionId))
              .all(),
        },
      );

      const totalRows =
        existingConventionIds.size +
        existingEventIds.size +
        plan.conventions.length +
        plan.events.length;
      if (totalRows > MAX_BACKUP_ROWS) {
        return fail("device-limit", {
          rows: totalRows,
          limit: MAX_BACKUP_ROWS,
        });
      }

      for (const batch of chunkRows(plan.conventions, CONVENTION_COLUMNS)) {
        tx.insert(conventions).values(batch).run();
      }
      for (const batch of chunkRows(plan.events, EVENT_COLUMNS)) {
        tx.insert(conventionEvents).values(batch).run();
      }
      // A star added on this device counts as a phone change, so a Watch tap
      // older than the restore no longer overrides it.
      for (const { id, ...patch } of plan.eventUpdates) {
        tx.update(conventionEvents)
          .set({ ...patch, updatedAt: nextEventUpdatedAt(now) })
          .where(eq(conventionEvents.id, id))
          .run();
      }

      catalogConventionIds = plan.catalogConventionIds;
      return plan.result;
    });
  } catch (error) {
    reportError(error, { scope: "data-import.write" });
    return fail("write-failed");
  }

  // Schedule refresh only applies a feed the last import took in full, and
  // that flag lives in AsyncStorage, not in the backup. A catalog download
  // always takes every session, so a restored catalog convention gets it back
  // here. A feed's category choice is not in the backup, so feeds stay off.
  if (outcome.ok) {
    await Promise.all(
      catalogConventionIds.map((id) => setScheduleAllCategories(id, true)),
    );
  }
  return outcome;
}

/**
 * Opens the picker and returns a validated envelope plus the counts a
 * confirmation prompt needs. Nothing is written and nothing is displayed: the
 * caller owns every message, so this never composes user-facing text.
 */
export async function pickBackupFile(): Promise<BackupPickOutcome> {
  let picked: DocumentPicker.DocumentPickerResult;
  try {
    picked = await DocumentPicker.getDocumentAsync({
      type: ["application/json", "text/plain", "*/*"],
      copyToCacheDirectory: true,
    });
  } catch (error) {
    reportError(error, { scope: "data-import.pick" });
    return fail("unreadable");
  }

  if (picked.canceled) return fail("cancelled");

  const file = picked.assets[0];
  if (!file) return fail("unreadable");

  let cachedFile: File;
  try {
    cachedFile = new File(file.uri);
  } catch (error) {
    reportError(error, { scope: "data-import.stat" });
    return fail("unreadable");
  }

  try {
    let actualBytes: number | null;
    try {
      actualBytes = cachedFile.size;
    } catch (error) {
      reportError(error, { scope: "data-import.stat" });
      return fail("unreadable");
    }

    // Picker metadata is optional and can be stale. The cached file is the value
    // we will actually read, so its filesystem size owns this boundary.
    if (
      actualBytes === null ||
      !Number.isFinite(actualBytes) ||
      actualBytes < 0
    ) {
      return fail("unreadable");
    }
    if (actualBytes > MAX_BACKUP_BYTES) {
      return fail("file-too-large", {
        bytes: actualBytes,
        limit: MAX_BACKUP_BYTES,
      });
    }

    let content: string;
    try {
      content = await cachedFile.text();
    } catch (error) {
      reportError(error, { scope: "data-import.read" });
      return fail("unreadable");
    }

    if (content.length > MAX_BACKUP_BYTES) {
      return fail("file-too-large", {
        bytes: content.length,
        limit: MAX_BACKUP_BYTES,
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      return fail("invalid-json");
    }

    return validateImportFile(parsed);
  } finally {
    cachedFile.delete();
  }
}

/**
 * Asks the user to confirm a restore. The caller owns the prompt, so it also
 * owns settling this promise: on Android an Alert is dismissible without any
 * button, and a confirm that never settles pins the mutation in `isPending`
 * and disables the whole Backup section until the app restarts.
 */
export type ImportConfirm = (preview: {
  conventionCount: number;
  eventCount: number;
}) => Promise<boolean>;

export interface UseImportDataOptions {
  confirm: ImportConfirm;
  /**
   * Called exactly once per run with the structured result, including
   * `{ ok: false, code: "cancelled" }` when the user backed out.
   */
  onOutcome: (outcome: ImportOutcome) => void;
}

export function useImportData({ confirm, onOutcome }: UseImportDataOptions) {
  const queryClient = useQueryClient();

  const mutation = useMutation<ImportOutcome>({
    mutationFn: async () => {
      const picked = await pickBackupFile();
      if (!picked.ok) return picked;

      const confirmed = await confirm({
        conventionCount: picked.conventionCount,
        eventCount: picked.eventCount,
      });
      if (!confirmed) return fail("cancelled");

      return importData(picked.envelope);
    },
    onSuccess: (outcome) => {
      if (outcome.ok) {
        queryClient.invalidateQueries({ queryKey: ["conventions"] });
      }
      onOutcome(outcome);
    },
    onError: (error) => {
      reportError(error, { scope: "data-import.mutation" });
      onOutcome(fail("write-failed"));
    },
  });

  return {
    importData: mutation.mutate,
    isLoading: mutation.isPending,
  };
}
