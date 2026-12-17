import * as conventionsRepo from "@/db/repositories/conventions";
import * as eventsRepo from "@/db/repositories/events";
import type { Convention, ConventionEvent } from "@/db/schema";
import {
  type ImportResult,
  runScheduleImport,
} from "@/hooks/useImportSchedule";
import { sessionsToImport } from "@/lib/catalog/adapter";
import { catalogScheduleUrl } from "@/lib/catalog/client";
import { resolveCatalogSource } from "@/lib/catalog/source-preference";
import { conventionStatusAt } from "@/lib/convention-list";
import { reportError } from "@/lib/error-reporting";
import { parseIcsPreferringFeedTimeZone } from "@/lib/import-policy";
import {
  fetchScheduleIcs,
  ScheduleFetchCancelledError,
} from "@/lib/sched-extractor";
import {
  type ScheduleChangeSummary,
  summarizeScheduleChanges,
} from "@/lib/schedule-changes";
import {
  getScheduleAllCategories,
  getScheduleAutoCheck,
  getScheduleCheckedAt,
  SCHEDULE_CHECK_INTERVAL_MS,
  setScheduleCheckedAt,
} from "@/lib/schedule-refresh-storage";
import { toSourceEvents, toSourceSnapshot } from "@/lib/schedule-source";
import { publishWidgetSnapshot } from "@/services/widget-snapshot";

/**
 * Re-reads a convention's saved feed and applies what it finds.
 *
 * The design rule this file exists to enforce: **a check the user did not ask
 * for never speaks unless it has something worth saying.** No error banners, no
 * spinners, no "couldn't reach the schedule" on convention wifi — a failed
 * background check is indistinguishable from no check at all. Only a check the
 * user pressed for is allowed to report a failure, and it does that at the call
 * site, not here.
 *
 * Changes are applied rather than queued behind a review. A review would be
 * false agency: the panel moved whether or not the user taps Apply, and the
 * only real question — "did I lose something I saved?" — is answered by the
 * tombstones in `planSourceReconciliation`, not by a diff screen.
 */

export type ScheduleRefreshResult =
  /** A gate said no. Nothing happened and nothing is shown. */
  | { status: "skipped" }
  /** The feed was read and matches. Worth saying, quietly. */
  | { status: "unchanged"; checkedAt: number }
  | { status: "applied"; checkedAt: number; summary: ScheduleChangeSummary }
  /**
   * The feed parsed but could not be trusted — empty, or nothing in it matched
   * what we hold, or too much of the schedule vanished at once. Deliberately
   * indistinguishable from `skipped` on screen: claiming "checked" would imply
   * "and it is fine", which is exactly what is not known.
   */
  | { status: "untrusted"; checkedAt: number }
  /** Offline, timed out, moved, or unparseable. Silent by construction. */
  | { status: "failed" };

/**
 * Columns a feed can correct without moving anything: wording and labels.
 * Time and place belong to the change summary, identity and the tombstone mark
 * to the planner.
 */
const CONTENT_COLUMNS = [
  "title",
  "description",
  "category",
  "sourceUrl",
  "isAgeRestricted",
  "ageRating",
  "contentWarning",
] as const;

const NOTHING_TO_REPORT: ScheduleChangeSummary = {
  moved: 0,
  gone: 0,
  savedMoved: 0,
  savedGone: 0,
  nowDropIn: 0,
  savedNowDropIn: 0,
};

/**
 * Whether the feed holds something to write that the change summary does not
 * count: a panel it has gained, or a stored one whose wording or labels it
 * corrected. Neither is news worth a notice, but both are the convention's
 * current schedule. Without this, a feed whose only change was fifteen new
 * panels was stamped "checked" and kept them out until an unrelated panel
 * happened to move.
 *
 * A convention holding no feed rows at all answers no: with nothing to overlap
 * there is no evidence this is the right feed, the same caution
 * `summarizeScheduleChanges` applies before it trusts one.
 *
 * A row an earlier build stored under an alarm's UID or an Events Calendar
 * export's UID answers yes through the last check: the event's current UID is
 * not stored yet, and the write re-files the row under it.
 */
function hasUnreportedChanges(
  stored: readonly ConventionEvent[],
  feed: ReturnType<typeof toSourceEvents>,
): boolean {
  const feedByUid = new Map(feed.map((event) => [event.sourceUid, event]));
  const storedUids = new Set<string>();
  for (const row of stored) {
    if (row.sourceUid === null) continue;
    storedUids.add(row.sourceUid);
    const match = feedByUid.get(row.sourceUid);
    // The same `?? null` reading `upsertBySourceUid` uses to skip an
    // unchanged row, so a difference this sees is one the write rewrites.
    if (
      match &&
      CONTENT_COLUMNS.some(
        (column) => (row[column] ?? null) !== (match[column] ?? null),
      )
    ) {
      return true;
    }
  }
  if (storedUids.size === 0) return false;
  return feed.some(
    (event) => event.sourceUid != null && !storedUids.has(event.sourceUid),
  );
}

/**
 * Whether a convention has a schedule source this refresh can re-read: a
 * catalog download (`catalogSlug`) or a saved feed (`icalUrl`).
 */
export function hasScheduleSource(
  convention: Pick<Convention, "catalogSlug" | "icalUrl">,
): boolean {
  return Boolean(convention.catalogSlug || convention.icalUrl);
}

/**
 * Whether a check the user presses for can run: every gate the refresh
 * applies except the automatic check's switch and interval, which a press
 * skips. The convention screen's "Check for Changes" item reads it, and the
 * refresh starts with it, so the menu never offers a check that is always
 * skipped. Asking only for a source showed the item on ended, archived and
 * category-filtered conventions, and pressing it answered with nothing.
 *
 * `now` is the refresh's clock, so the menu and the automatic check agree.
 * Dates decide "ended": nothing writes the stored status when they pass.
 */
export async function canCheckSchedule(
  convention: Pick<
    Convention,
    | "id"
    | "catalogSlug"
    | "icalUrl"
    | "startDate"
    | "endDate"
    | "timeZone"
    | "archivedAt"
  >,
  now: number,
): Promise<boolean> {
  if (!hasScheduleSource(convention)) return false;
  // An ended or archived convention's feed is not news, and a convention the
  // user filed away should not be reaching the network. The device zone is
  // only the fallback `conventionStatusAt` uses when the con has none.
  const ended =
    conventionStatusAt(
      convention,
      new Date(now),
      Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    ) === "ended";
  if (ended || convention.archivedAt !== null) return false;
  // Without the full category set on the last import there is no record of
  // what the user chose to leave out, and applying the feed wholesale would
  // quietly reinstate it. See `getScheduleAllCategories`.
  return getScheduleAllCategories(convention.id);
}

export interface ScheduleRefreshDeps {
  /** Invalidates the react-query keys the schedule screens read. */
  refreshCaches: (conventionId: string) => Promise<unknown>;
}

export interface ScheduleRefreshOptions {
  /**
   * Set when the user pressed for this. Skips the throttle only — every safety
   * gate still applies, because "I asked for it" is not evidence that a feed
   * returning one event means the convention cancelled everything else.
   */
  force?: boolean;
  now?: number;
  /**
   * Abandons the network read when the caller stops caring -- a screen that
   * blurred, or a check superseded by a newer one. The fetch used to keep
   * running to its 30s timeout regardless.
   */
  signal?: AbortSignal;
}

export async function refreshConventionSchedule(
  convention: Convention,
  deps: ScheduleRefreshDeps,
  options: ScheduleRefreshOptions = {},
): Promise<ScheduleRefreshResult> {
  const { force = false, now = Date.now(), signal } = options;

  if (!(await canCheckSchedule(convention, now))) return { status: "skipped" };
  if (!force && !(await getScheduleAutoCheck())) return { status: "skipped" };

  if (!force) {
    const checkedAt = await getScheduleCheckedAt(convention.id);
    if (checkedAt !== null && now - checkedAt < SCHEDULE_CHECK_INTERVAL_MS) {
      return { status: "skipped" };
    }
  }

  try {
    if (convention.catalogSlug) {
      const source = resolveCatalogSource(__DEV__);
      // The saved slug, not the index. Find still lists past conventions.
      const edition = await source.edition(convention.catalogSlug, signal);
      if (!edition) {
        await setScheduleCheckedAt(convention.id, now);
        return { status: "failed" };
      }
      if (
        convention.providedBy !==
          (edition.providedBy === "organizer"
            ? "organizer"
            : "conpaws_staff") ||
        (edition.officialUrl && convention.officialUrl !== edition.officialUrl)
      ) {
        await conventionsRepo.update(convention.id, {
          providedBy:
            edition.providedBy === "organizer" ? "organizer" : "conpaws_staff",
          officialUrl: edition.officialUrl ?? convention.officialUrl,
        });
        await deps.refreshCaches(convention.id);
      }
      if (edition.revision <= (convention.catalogRevision ?? 0)) {
        await setScheduleCheckedAt(convention.id, now);
        return { status: "unchanged", checkedAt: now };
      }
      const schedule = await source.schedule(
        convention.catalogSlug,
        signal,
        edition.revision,
        edition.id,
      );
      if (
        schedule.conventionId !== edition.id ||
        schedule.revision !== edition.revision ||
        schedule.slug !== convention.catalogSlug
      ) {
        throw new Error("Catalog schedule did not match the edition revision");
      }
      const { parsedEvents, sourceSnapshot } = sessionsToImport(schedule, {
        scheduleUrl: catalogScheduleUrl(
          convention.catalogSlug,
          edition.id,
          edition.revision,
        ),
      });
      const stored = await eventsRepo.getByConventionId(convention.id);
      const outcome = summarizeScheduleChanges(
        stored,
        parsedEvents.map((event) => ({
          sourceUid: event.sourceUid,
          startTime: event.startTime.toISOString(),
          endTime: event.endTime?.toISOString() ?? null,
          room: event.room,
          location: event.location,
          isInSchedule: false,
          feedStatus: null,
        })),
        sourceSnapshot.cancelledOccurrences.map((event) => event.sourceUid),
      );
      if (
        schedule.status === "not-released" ||
        outcome.status === "untrusted"
      ) {
        await setScheduleCheckedAt(convention.id, now);
        return { status: "untrusted", checkedAt: now };
      }

      const result = await runScheduleImport({
        parsedEvents,
        conventionId: convention.id,
        sourceSnapshot,
      });
      await conventionsRepo.update(convention.id, {
        catalogRevision: schedule.revision,
        providedBy:
          (schedule.providedBy ?? edition.providedBy) === "organizer"
            ? "organizer"
            : "conpaws_staff",
        officialUrl:
          schedule.officialUrl ?? edition.officialUrl ?? convention.officialUrl,
        timeZone: schedule.timezone,
      });
      await setScheduleCheckedAt(convention.id, now);
      await publishWidgetSnapshot().catch(() => false);
      await deps.refreshCaches(convention.id);
      return {
        status: "applied",
        checkedAt: now,
        summary: {
          ...(outcome.status === "changed"
            ? outcome.summary
            : NOTHING_TO_REPORT),
          savedGone: result.tombstoned,
        },
      };
    }

    if (!convention.icalUrl) return { status: "skipped" };
    const fetched = await fetchScheduleIcs(convention.icalUrl, { signal });
    const parsed = parseIcsPreferringFeedTimeZone(
      fetched.icsContent,
      convention.timeZone ?? undefined,
    );

    // A feed with no zone of its own needs one supplied. Guessing would shift
    // every event and report the whole schedule as moved.
    if (parsed.requiresTimeZone) return { status: "failed" };

    const stored = await eventsRepo.getByConventionId(convention.id);
    const outcome = summarizeScheduleChanges(
      stored,
      parsed.events.map((event) => ({
        sourceUid: event.sourceUid,
        startTime: event.startTime.toISOString(),
        endTime: event.endTime?.toISOString() ?? null,
        room: event.room,
        location: event.location,
        isInSchedule: false,
        feedStatus: null,
        isAllDay: event.isAllDay,
        previousSourceUid: event.previousSourceUid,
      })),
      parsed.cancelledSourceUids,
    );

    if (outcome.status === "untrusted") {
      // Stamped anyway: a feed that is broken now will still be broken in
      // thirty seconds, and re-fetching it on every glance helps nobody.
      await setScheduleCheckedAt(convention.id, now);
      return { status: "untrusted", checkedAt: now };
    }

    // "Unchanged" here means nothing stored moved or went. New panels and
    // corrected wording still go through the import, as a quiet `applied`.
    if (
      outcome.status === "unchanged" &&
      !hasUnreportedChanges(
        stored,
        toSourceEvents(parsed.events, convention.id),
      )
    ) {
      await setScheduleCheckedAt(convention.id, now);
      return { status: "unchanged", checkedAt: now };
    }

    let result: ImportResult;
    try {
      result = await runScheduleImport({
        parsedEvents: parsed.events,
        conventionId: convention.id,
        sourceSnapshot: toSourceSnapshot(parsed, true),
      });
    } catch (error) {
      // The write failed, so nothing is claimed. No stamp either: the next
      // glance should try again rather than wait out the interval.
      reportError(error, { scope: "schedule-refresh.apply" });
      return { status: "failed" };
    }

    // Stamped BEFORE the caches are invalidated, and that order is
    // load-bearing. Invalidating re-fetches the convention row, which changes
    // the identity of the hook's callback and re-fires the focus effect that
    // called this. The fresh stamp is what makes that second pass skip on the
    // interval instead of fetching and applying the same feed again, forever.
    await setScheduleCheckedAt(convention.id, now);
    // The widget and Watch read the events this just rewrote, and the caller's
    // cache invalidation is what redraws the screen underneath the user.
    await publishWidgetSnapshot().catch(() => false);
    await deps.refreshCaches(convention.id);

    return {
      status: "applied",
      checkedAt: now,
      summary: {
        ...(outcome.status === "changed" ? outcome.summary : NOTHING_TO_REPORT),
        // The planner is the authority on what actually went. It resolves
        // series identities the flat comparison cannot see, so its count is
        // the one the user is shown.
        savedGone: result.tombstoned,
      },
    };
  } catch (error) {
    // Abandoning a check because the screen went away is not a failure and is
    // not worth reporting; `skipped` leaves the UI exactly as it was.
    if (error instanceof ScheduleFetchCancelledError)
      return { status: "skipped" };
    reportError(error, { scope: "schedule-refresh.check" });
    return { status: "failed" };
  }
}
