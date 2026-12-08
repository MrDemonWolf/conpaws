import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { adoptPreviousSourceUids } from "@/lib/schedule-source";
import { db } from "../index";
import {
  type ConventionEvent,
  conventionEvents,
  conventions,
  type NewConventionEvent,
} from "../schema";

/** A phone edit must get a distinct version even within the same millisecond
 * or after a clock rollback. SQLite evaluates this against the row it writes. */
export function nextEventUpdatedAt(now: string) {
  return sql<string>`max(${now}, coalesce(strftime('%Y-%m-%dT%H:%M:%fZ', ${conventionEvents.updatedAt}, '+0.001 seconds'), ${now}))`;
}

function generateId(): string {
  return `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function conventionEventsQuery(conventionId: string) {
  return db
    .select()
    .from(conventionEvents)
    .where(eq(conventionEvents.conventionId, conventionId))
    .orderBy(
      conventionEvents.startTime,
      conventionEvents.room,
      conventionEvents.title,
      conventionEvents.id,
    );
}

export async function getByConventionId(
  conventionId: string,
): Promise<ConventionEvent[]> {
  return conventionEventsQuery(conventionId);
}

export async function getByConventionIdPage(
  conventionId: string,
  limit: number,
  offset: number,
): Promise<ConventionEvent[]> {
  return conventionEventsQuery(conventionId).limit(limit).offset(offset);
}

export async function getById(
  id: string,
): Promise<ConventionEvent | undefined> {
  const results = await db
    .select()
    .from(conventionEvents)
    .where(eq(conventionEvents.id, id));
  return results[0];
}

export async function batchInsert(
  events: Omit<NewConventionEvent, "id" | "createdAt" | "updatedAt">[],
): Promise<string[]> {
  if (events.length === 0) return [];
  const now = new Date().toISOString();
  const rows = events.map((e) => ({
    ...e,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  }));
  await db.insert(conventionEvents).values(rows);
  return rows.map((row) => row.id);
}

export interface UpsertResult {
  added: number;
  updated: number;
  identityUpdated: number;
  removedEventIds: string[];
  /**
   * Saved events the feed dropped. They are still in the table, marked — but
   * their reminders must be cancelled, which happens outside the transaction.
   */
  tombstonedEventIds: string[];
  unresolvedSeries: string[];
}

export type SourceEventInput = Omit<
  NewConventionEvent,
  "id" | "createdAt" | "updatedAt"
> & {
  legacySourceUid?: string | null;
  /** See `ParsedEvent.previousSourceUid`. Matching only, never stored. */
  previousSourceUid?: string | null;
};

export interface SourceOccurrenceIdentity {
  sourceUid: string;
  legacySourceUid: string | null;
  /** See `ParsedEvent.previousSourceUid`. */
  previousSourceUid?: string | null;
  startTime: string | null;
  recurrenceTime: string | null;
  title: string | null;
  sourceUrl: string | null;
}

export interface SourceSnapshot {
  activeOccurrences: SourceOccurrenceIdentity[];
  cancelledOccurrences: SourceOccurrenceIdentity[];
  authoritative: boolean;
}

interface PlannedUpdate {
  existingId: string;
  event: SourceEventInput;
}

export interface PlannedIdentityUpdate {
  existingId: string;
  sourceUid: string;
}

export type FeedStatus = "cancelled" | "removed";

/**
 * An event the user saved that the feed stopped publishing.
 *
 * It is deliberately not a removal. Deleting it would take the user's own
 * decision with it — the star, the reminder, and any memory that the panel was
 * ever on the schedule — on nothing more than one fetch of a file we do not
 * control. Marking the row keeps the answer to "wasn't there something at
 * three?" on screen, where the question gets asked.
 */
export interface PlannedTombstone {
  existingId: string;
  status: FeedStatus;
}

export interface SourceReconciliationPlan {
  inserts: SourceEventInput[];
  updates: PlannedUpdate[];
  identityUpdates: PlannedIdentityUpdate[];
  removals: ConventionEvent[];
  /** Saved events the feed dropped. Marked in place rather than deleted. */
  tombstones: PlannedTombstone[];
  unresolvedSeries: string[];
}

interface SeriesGroup {
  baseUid: string;
  active: Map<string, SourceOccurrenceIdentity>;
  cancelled: Map<string, SourceOccurrenceIdentity>;
}

function identityBase(identity: SourceOccurrenceIdentity): string {
  return identity.legacySourceUid ?? identity.sourceUid;
}

function matchesOccurrenceTime(
  event: ConventionEvent,
  identity: SourceOccurrenceIdentity,
): boolean {
  return (
    event.startTime === identity.startTime ||
    event.startTime === identity.recurrenceTime
  );
}

function byStartTimeThenId(
  left: ConventionEvent,
  right: ConventionEvent,
): number {
  return (
    left.startTime.localeCompare(right.startTime) ||
    left.id.localeCompare(right.id)
  );
}

export function planSourceReconciliation(
  existing: ConventionEvent[],
  events: SourceEventInput[],
  snapshot: SourceSnapshot,
): SourceReconciliationPlan {
  const selectedByUid = new Map<string, SourceEventInput>();
  for (const event of events) {
    if (event.sourceUid) selectedByUid.set(event.sourceUid, event);
  }

  const cancelledByUid = new Map(
    snapshot.cancelledOccurrences.map((identity) => [
      identity.sourceUid,
      identity,
    ]),
  );
  const activeByUid = new Map<string, SourceOccurrenceIdentity>();
  for (const identity of snapshot.activeOccurrences) {
    if (!cancelledByUid.has(identity.sourceUid)) {
      activeByUid.set(identity.sourceUid, identity);
    }
  }
  for (const event of selectedByUid.values()) {
    const sourceUid = event.sourceUid;
    if (
      !sourceUid ||
      activeByUid.has(sourceUid) ||
      cancelledByUid.has(sourceUid)
    ) {
      continue;
    }
    activeByUid.set(sourceUid, {
      sourceUid,
      legacySourceUid: event.legacySourceUid ?? null,
      startTime: event.startTime,
      recurrenceTime: null,
      title: event.title,
      sourceUrl: event.sourceUrl ?? null,
    });
  }

  const groups = new Map<string, SeriesGroup>();
  function getGroup(identity: SourceOccurrenceIdentity): SeriesGroup {
    const baseUid = identityBase(identity);
    let group = groups.get(baseUid);
    if (!group) {
      group = {
        baseUid,
        active: new Map(),
        cancelled: new Map(),
      };
      groups.set(baseUid, group);
    }
    return group;
  }
  for (const identity of activeByUid.values()) {
    getGroup(identity).active.set(identity.sourceUid, identity);
  }
  for (const identity of cancelledByUid.values()) {
    getGroup(identity).cancelled.set(identity.sourceUid, identity);
  }

  const sourceRows = existing
    .filter(
      (event): event is ConventionEvent & { sourceUid: string } =>
        event.sourceUid !== null,
    )
    .sort(byStartTimeThenId);
  // A row an earlier build stored under another identity is planned as the
  // event it stands for. Its stored `sourceUid` is left as it is, so a match
  // still writes the current identity over it.
  const adoptedUids = adoptPreviousSourceUids(
    new Set(sourceRows.map((event) => event.sourceUid)),
    Array.from(activeByUid.values(), (identity) => ({
      sourceUid: identity.sourceUid,
      previousSourceUid:
        identity.previousSourceUid ??
        selectedByUid.get(identity.sourceUid)?.previousSourceUid,
    })),
    new Set([...activeByUid.keys(), ...cancelledByUid.keys()]),
  );
  const plannedUid = (event: (typeof sourceRows)[number]): string =>
    adoptedUids.get(event.sourceUid) ?? event.sourceUid;
  const sourceRowsByUid = new Map<string, typeof sourceRows>();
  const sourceRowsBySeries = new Map<string, typeof sourceRows>();
  function addIndexedRow(
    index: Map<string, typeof sourceRows>,
    key: string,
    event: (typeof sourceRows)[number],
  ): void {
    const rows = index.get(key);
    if (rows) rows.push(event);
    else index.set(key, [event]);
  }
  for (const event of sourceRows) {
    const uid = plannedUid(event);
    addIndexedRow(sourceRowsByUid, uid, event);
    addIndexedRow(sourceRowsBySeries, uid, event);
    for (let separator = uid.indexOf("|"); separator >= 0; ) {
      addIndexedRow(sourceRowsBySeries, uid.slice(0, separator), event);
      separator = uid.indexOf("|", separator + 1);
    }
  }
  const inserts: SourceEventInput[] = [];
  const updates: PlannedUpdate[] = [];
  const identityUpdates: PlannedIdentityUpdate[] = [];
  const removalsById = new Map<string, ConventionEvent>();
  const tombstonesById = new Map<string, PlannedTombstone>();
  const handledIds = new Set<string>();
  const protectedIds = new Set<string>();
  const unresolvedSeries: string[] = [];

  /**
   * The one choke point every disappearance passes through.
   *
   * An event the user saved is marked, not deleted — see `PlannedTombstone`.
   * Everything else is still dropped, because a schedule that kept every panel
   * a convention ever published would be unreadable within a day.
   */
  function addRemoval(event: ConventionEvent, status: FeedStatus): void {
    if (event.isInSchedule) {
      tombstonesById.set(event.id, { existingId: event.id, status });
    } else {
      removalsById.set(event.id, event);
    }
    handledIds.add(event.id);
  }

  for (const group of Array.from(groups.values()).sort((left, right) =>
    left.baseUid.localeCompare(right.baseUid),
  )) {
    const identities = [...group.active.values(), ...group.cancelled.values()];
    const knownSourceUids = new Set(
      identities.map((identity) => identity.sourceUid),
    );
    const hasSeriesTombstone = Array.from(group.cancelled.values()).some(
      (identity) => identity.legacySourceUid === null,
    );
    const groupExistingById = new Map<string, (typeof sourceRows)[number]>();
    for (const sourceUid of new Set([group.baseUid, ...knownSourceUids])) {
      for (const event of sourceRowsByUid.get(sourceUid) ?? []) {
        groupExistingById.set(event.id, event);
      }
    }
    if (hasSeriesTombstone) {
      for (const event of sourceRowsBySeries.get(group.baseUid) ?? []) {
        groupExistingById.set(event.id, event);
      }
    }
    const groupExisting = Array.from(groupExistingById.values()).sort(
      byStartTimeThenId,
    );

    if (hasSeriesTombstone) {
      for (const event of sourceRowsBySeries.get(group.baseUid) ?? []) {
        addRemoval(event, "cancelled");
      }
      continue;
    }

    const work = [...group.active.values(), ...group.cancelled.values()];
    const assignments = new Map<string, ConventionEvent>();
    const claimedIds = new Set<string>();
    const bareRows = groupExisting.filter(
      (event) => plannedUid(event) === group.baseUid,
    );
    let ambiguous = false;

    if (
      work.length === 1 &&
      work[0].legacySourceUid === null &&
      work[0].sourceUid === group.baseUid &&
      bareRows.length === 1
    ) {
      assignments.set(work[0].sourceUid, bareRows[0]);
      claimedIds.add(bareRows[0].id);
    }

    for (const identity of work) {
      if (identity.sourceUid === group.baseUid) continue;
      const exactRows = groupExisting.filter(
        (event) =>
          plannedUid(event) === identity.sourceUid && !claimedIds.has(event.id),
      );
      if (exactRows.length === 1) {
        assignments.set(identity.sourceUid, exactRows[0]);
        claimedIds.add(exactRows[0].id);
      } else if (exactRows.length > 1) {
        const evidenced = exactRows.filter((event) =>
          matchesOccurrenceTime(event, identity),
        );
        if (evidenced.length === 1) {
          assignments.set(identity.sourceUid, evidenced[0]);
          claimedIds.add(evidenced[0].id);
        } else {
          ambiguous = true;
        }
      }
    }

    while (!ambiguous) {
      const pending = work.filter(
        (identity) => !assignments.has(identity.sourceUid),
      );
      const available = bareRows.filter((event) => !claimedIds.has(event.id));
      const candidatesByUid = new Map<string, ConventionEvent[]>();
      const candidateCountByEventId = new Map<string, number>();

      for (const identity of pending) {
        const candidates = available.filter((event) =>
          matchesOccurrenceTime(event, identity),
        );
        candidatesByUid.set(identity.sourceUid, candidates);
        for (const candidate of candidates) {
          candidateCountByEventId.set(
            candidate.id,
            (candidateCountByEventId.get(candidate.id) ?? 0) + 1,
          );
        }
      }

      const uniqueMatches = pending
        .map((identity) => ({
          identity,
          candidates: candidatesByUid.get(identity.sourceUid) ?? [],
        }))
        .filter(
          ({ candidates }) =>
            candidates.length === 1 &&
            candidateCountByEventId.get(candidates[0].id) === 1,
        );
      if (uniqueMatches.length === 0) break;

      for (const { identity, candidates } of uniqueMatches) {
        assignments.set(identity.sourceUid, candidates[0]);
        claimedIds.add(candidates[0].id);
      }
    }

    let remainingWork = work.filter(
      (identity) => !assignments.has(identity.sourceUid),
    );
    let remainingBare = bareRows.filter((event) => !claimedIds.has(event.id));
    if (
      !ambiguous &&
      snapshot.authoritative &&
      remainingWork.length === 1 &&
      remainingBare.length === 1
    ) {
      assignments.set(remainingWork[0].sourceUid, remainingBare[0]);
      claimedIds.add(remainingBare[0].id);
      remainingWork = [];
      remainingBare = [];
    }

    if (!ambiguous && remainingWork.length > 0 && remainingBare.length > 0) {
      ambiguous = true;
    }

    if (ambiguous) {
      unresolvedSeries.push(group.baseUid);
      for (const event of sourceRowsBySeries.get(group.baseUid) ?? []) {
        protectedIds.add(event.id);
      }
      continue;
    }

    for (const identity of group.active.values()) {
      const matched = assignments.get(identity.sourceUid);
      const selected = selectedByUid.get(identity.sourceUid);
      if (matched) {
        handledIds.add(matched.id);
        if (selected) {
          updates.push({ existingId: matched.id, event: selected });
        } else if (matched.sourceUid !== identity.sourceUid) {
          identityUpdates.push({
            existingId: matched.id,
            sourceUid: identity.sourceUid,
          });
        }
      } else if (selected) {
        inserts.push(selected);
      }
    }

    for (const identity of group.cancelled.values()) {
      const matched = assignments.get(identity.sourceUid);
      if (matched) addRemoval(matched, "cancelled");
    }

    if (snapshot.authoritative) {
      // Left over inside a group the feed still publishes: the occurrence is
      // gone rather than announced as cancelled, so it earns the weaker word.
      for (const event of remainingBare) addRemoval(event, "removed");
    }
  }

  if (snapshot.authoritative) {
    const activeSourceUids = new Set(activeByUid.keys());
    for (const event of sourceRows) {
      if (
        handledIds.has(event.id) ||
        protectedIds.has(event.id) ||
        removalsById.has(event.id)
      ) {
        continue;
      }
      if (!activeSourceUids.has(plannedUid(event))) {
        addRemoval(event, "removed");
      }
    }
  }

  return {
    inserts,
    updates,
    identityUpdates,
    removals: Array.from(removalsById.values()),
    tombstones: Array.from(tombstonesById.values()),
    unresolvedSeries: unresolvedSeries.sort(),
  };
}

export async function upsertBySourceUid(
  events: SourceEventInput[],
  conventionId: string,
  snapshot: SourceSnapshot,
): Promise<UpsertResult> {
  return db.transaction((tx) => {
    const existing = tx
      .select()
      .from(conventionEvents)
      .where(eq(conventionEvents.conventionId, conventionId))
      .all();
    const plan = planSourceReconciliation(existing, events, snapshot);
    const now = new Date().toISOString();
    const existingById = new Map(existing.map((row) => [row.id, row]));

    for (const { existingId, event } of plan.updates) {
      const fields = {
        title: event.title,
        description: event.description,
        startTime: event.startTime,
        endTime: event.endTime,
        location: event.location,
        room: event.room,
        category: event.category,
        type: event.type,
        sourceUid: event.sourceUid,
        sourceUrl: event.sourceUrl,
        isAgeRestricted: event.isAgeRestricted,
        ageRating: event.ageRating,
        contentWarning: event.contentWarning,
        // The feed is publishing this event again, so any mark it collected
        // while missing is stale. Feeds churn their identifiers routinely;
        // clearing here is what makes a tombstone recoverable instead of a
        // one-way door.
        feedStatus: null,
      };
      // A row the feed republished unchanged keeps its updatedAt, so that
      // stays the time something about this event actually changed. A Watch
      // tap older than it is ignored (watch-commands.ts), and a refresh that
      // changed some other panel must not discard it.
      const current = existingById.get(existingId);
      if (
        current &&
        Object.entries(fields).every(
          ([key, value]) =>
            (current[key as keyof typeof fields] ?? null) === (value ?? null),
        )
      )
        continue;
      tx.update(conventionEvents)
        .set({ ...fields, updatedAt: nextEventUpdatedAt(now) })
        .where(eq(conventionEvents.id, existingId))
        .run();
    }
    for (const identityUpdate of plan.identityUpdates) {
      tx.update(conventionEvents)
        .set({
          sourceUid: identityUpdate.sourceUid,
          feedStatus: null,
          updatedAt: nextEventUpdatedAt(now),
        })
        .where(eq(conventionEvents.id, identityUpdate.existingId))
        .run();
    }
    for (const tombstone of plan.tombstones) {
      // `isInSchedule` and `reminderMinutes` are left alone on purpose: they
      // record what the user decided, and the user has not decided anything.
      // The OS notification is cancelled by the caller, outside this
      // transaction, so the row keeps the intent while nothing fires.
      tx.update(conventionEvents)
        .set({
          feedStatus: tombstone.status,
          updatedAt: nextEventUpdatedAt(now),
        })
        .where(eq(conventionEvents.id, tombstone.existingId))
        .run();
    }
    for (const event of plan.inserts) {
      const {
        legacySourceUid: _legacy,
        previousSourceUid: _previous,
        ...row
      } = event;
      tx.insert(conventionEvents)
        .values({
          ...row,
          id: generateId(),
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    for (const event of plan.removals) {
      tx.delete(conventionEvents)
        .where(eq(conventionEvents.id, event.id))
        .run();
    }

    return {
      added: plan.inserts.length,
      updated: plan.updates.length,
      identityUpdated: plan.identityUpdates.length,
      removedEventIds: plan.removals.map((event) => event.id),
      tombstonedEventIds: plan.tombstones.map(
        (tombstone) => tombstone.existingId,
      ),
      unresolvedSeries: plan.unresolvedSeries,
    };
  });
}

export async function getAllWithReminders(): Promise<ConventionEvent[]> {
  return db
    .select()
    .from(conventionEvents)
    .where(isNotNull(conventionEvents.reminderMinutes));
}

export async function update(
  id: string,
  data: Partial<Omit<NewConventionEvent, "id" | "createdAt">>,
  onlyIfUpdatedAt?: string,
) {
  const [written] = await db
    .update(conventionEvents)
    .set({ ...data, updatedAt: nextEventUpdatedAt(new Date().toISOString()) })
    .where(
      and(
        eq(conventionEvents.id, id),
        onlyIfUpdatedAt === undefined
          ? undefined
          : eq(conventionEvents.updatedAt, onlyIfUpdatedAt),
      ),
    )
    .returning({ updatedAt: conventionEvents.updatedAt });
  return written ?? null;
}

/**
 * Forgets a reminder whose moment has passed. Housekeeping rather than a
 * change anyone made, so `updatedAt` is left alone: a Watch "remove" tapped
 * when the reminder fired must not read as older than the row it removes
 * just because the phone tidied the reminder away first.
 */
export async function clearPassedReminder(id: string): Promise<void> {
  await db
    .update(conventionEvents)
    .set({ reminderMinutes: null })
    .where(eq(conventionEvents.id, id));
}

/**
 * Saves and unsaves several events at once, in one transaction, for the
 * compare sheet. Unsaved rows also lose their reminder minutes: a reminder
 * for a panel the user just dropped would announce a plan they no longer
 * have. The OS request is cancelled by the caller before this runs.
 */
export async function setScheduleMembership(
  changes: readonly { id: string; isInSchedule: boolean }[],
): Promise<void> {
  if (changes.length === 0) return;
  const updatedAt = nextEventUpdatedAt(new Date().toISOString());
  await db.transaction((tx) => {
    for (const change of changes) {
      tx.update(conventionEvents)
        .set(
          change.isInSchedule
            ? { isInSchedule: true, updatedAt }
            : {
                isInSchedule: false,
                reminderMinutes: null,
                visitStartTime: null,
                visitEndTime: null,
                updatedAt,
              },
        )
        .where(eq(conventionEvents.id, change.id))
        .run();
    }
  });
}

export async function getIdsByConventionId(
  conventionId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: conventionEvents.id })
    .from(conventionEvents)
    .where(eq(conventionEvents.conventionId, conventionId));
  return rows.map((r) => r.id);
}

export interface SavedEventRow {
  event: ConventionEvent;
  conventionName: string;
  conventionTimeZone: string | null;
}

/**
 * Every starred event across every convention, for the Schedule tab.
 *
 * Joined rather than fetched per convention: the tab needs the convention's
 * name and time zone on each row, and the whole point is that the user has
 * more than one convention saved.
 *
 * An archived convention is off the plan: archiving cancels its reminders and
 * refuses tracking, so its saved events stay out of the tab as well. Their
 * stars and reminder choices are kept for Unarchive.
 */
export async function getAllInSchedule(): Promise<SavedEventRow[]> {
  const rows = await db
    .select({
      event: conventionEvents,
      conventionName: conventions.name,
      conventionTimeZone: conventions.timeZone,
    })
    .from(conventionEvents)
    .innerJoin(conventions, eq(conventionEvents.conventionId, conventions.id))
    .where(
      and(
        eq(conventionEvents.isInSchedule, true),
        isNull(conventions.archivedAt),
      ),
    );

  return rows;
}
