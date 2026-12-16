import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as eventsRepo from "@/db/repositories/events";
import { plannedEvent } from "@/lib/drop-in-visit";
import { reportError } from "@/lib/error-reporting";
import type { ParsedEvent } from "@/lib/ical-parser";
import { toSourceEvents } from "@/lib/schedule-source";
import {
  cancelEventReminder,
  scheduleEventReminder,
  withReminderLock,
} from "@/services/notifications";

export interface ImportInput {
  parsedEvents: ParsedEvent[];
  conventionId: string;
  sourceSnapshot: eventsRepo.SourceSnapshot;
}

export interface ImportResult {
  added: number;
  updated: number;
  unresolved: number;
  removed: number;
  /**
   * Saved events the feed stopped publishing. They are still on the schedule,
   * marked, so this is a count of things to look at rather than things lost.
   */
  tombstoned: number;
  /** Reminders whose moment has passed; the saved choice went with it. */
  remindersCleared: number;
  /**
   * Reminders the user still wants that the OS is not holding a request for,
   * because permission is missing or the notification store refused it.
   */
  remindersPaused: number;
}

/** The columns `rearmImportedReminders` needs off a stored row. */
export interface ImportedReminderEvent {
  endTime?: string | null;
  visitStartTime?: string | null;
  visitEndTime?: string | null;
  id: string;
  conventionId: string;
  title: string;
  startTime: string;
  room: string | null;
  location: string | null;
  reminderMinutes: number | null;
}

export interface ReminderRearmResult {
  rescheduled: number;
  cleared: number;
  paused: number;
}

/**
 * Re-files the OS request for every reminder that survived a re-import.
 *
 * `reminderMinutes` is the user's intent, not a cache of the OS request, so a
 * request that cannot be filed leaves the column alone and is counted as
 * paused. Only a reminder whose moment has already passed is genuinely spent,
 * and only that clears the column. The previous version cleared it whenever
 * `scheduleEventReminder` returned null or threw, which destroyed the setting
 * for a transient failure and put the row beyond the reach of
 * `reconcileEventReminders`, since that only walks rows that still have one.
 */
export async function rearmImportedReminders(
  events: readonly ImportedReminderEvent[],
  now: number = Date.now(),
): Promise<ReminderRearmResult> {
  let rescheduled = 0;
  let cleared = 0;
  let paused = 0;

  for (const sourceEvent of events) {
    const event = plannedEvent({
      ...sourceEvent,
      endTime: sourceEvent.endTime ?? null,
      isInSchedule: true,
    });
    if (
      sourceEvent.reminderMinutes !== null &&
      event.reminderMinutes === null
    ) {
      await cancelEventReminder(event.id);
      paused++;
      continue;
    }
    const minutes = event.reminderMinutes;
    if (minutes === null) continue;

    const triggerMs = new Date(event.startTime).getTime() - minutes * 60 * 1000;
    if (Number.isFinite(triggerMs) && triggerMs <= now) {
      await cancelEventReminder(event.id);
      await eventsRepo.clearPassedReminder(event.id);
      cleared++;
      continue;
    }

    let notificationId: string | null = null;
    try {
      notificationId = await scheduleEventReminder(
        {
          id: event.id,
          conventionId: event.conventionId,
          title: event.title,
          startTime: event.startTime,
          room: event.room ?? event.location,
        },
        minutes,
        { requestPermission: false },
      );
    } catch (error) {
      reportError(error, { scope: "schedule-import.reminder-reschedule" });
    }

    if (notificationId) {
      rescheduled++;
    } else {
      paused++;
    }
  }

  return { rescheduled, cleared, paused };
}

/**
 * The write half of an import, with no React in it.
 *
 * Lifted out of the mutation so an unattended re-check can reuse the exact
 * path a hand-run import takes. A second implementation would be a second set
 * of reconciliation bugs, on the one code path that deletes rows.
 */
export async function runScheduleImport({
  parsedEvents,
  conventionId,
  sourceSnapshot,
}: ImportInput): Promise<ImportResult> {
  const mapped = toSourceEvents(parsedEvents, conventionId);

  // The row rewrite and the OS re-file are one step. A reconcile that read
  // the old times would otherwise cancel the new requests as stale, or
  // re-file reminders for panels this import just withdrew.
  const { result, reminders } = await withReminderLock(async () => {
    const result = await eventsRepo.upsertBySourceUid(
      mapped,
      conventionId,
      sourceSnapshot,
    );

    let reminders: ReminderRearmResult = {
      rescheduled: 0,
      cleared: 0,
      paused: 0,
    };
    try {
      // Tombstoned events keep `reminderMinutes` — that column records what the
      // user asked for, and they have not changed their mind. What must not
      // survive is the OS request, or the phone would announce a panel the
      // convention is no longer running.
      await Promise.all(
        [...result.removedEventIds, ...result.tombstonedEventIds].map(
          (eventId) => cancelEventReminder(eventId),
        ),
      );
      const importedUids = new Set(mapped.map((event) => event.sourceUid));
      const allDayUids = new Set(
        parsedEvents
          .filter((event) => event.isAllDay)
          .map((event) => event.sourceUid),
      );
      const importedEvents = (
        await eventsRepo.getByConventionId(conventionId)
      ).filter((event) => event.sourceUid && importedUids.has(event.sourceUid));
      const allDayRows = importedEvents.filter(
        (event) => event.sourceUid && allDayUids.has(event.sourceUid),
      );
      await Promise.all(
        allDayRows.map((event) => cancelEventReminder(event.id)),
      );
      reminders = await rearmImportedReminders(
        importedEvents.filter((event) => !allDayRows.includes(event)),
      );
    } catch (error) {
      // SQLite already committed. Every reminder keeps its saved choice, so the
      // next launch's reconciliation re-files whatever is missing.
      reportError(error, { scope: "schedule-import.reminders" });
    }

    return { result, reminders };
  });

  // A tracked event the feed dropped or tombstoned stops now, next to the
  // reminder cancel above. The feed cannot say "cancelled" here, so both count
  // as removed. Loaded lazily so this module, which the import tests load in
  // plain Node, does not pull in the native presenters until it is needed.
  const droppedEventIds = [
    ...result.removedEventIds,
    ...result.tombstonedEventIds,
  ];
  if (droppedEventIds.length > 0) {
    try {
      const { stopTrackingIfAffected } = await import(
        "@/services/tracked-event"
      );
      await stopTrackingIfAffected({ eventIds: droppedEventIds }, "removed");
    } catch (error) {
      // The rows are already written; the next reconcile reads them and stops.
      reportError(error, { scope: "schedule-import.tracked-event" });
    }
  }

  return {
    added: result.added,
    updated: result.updated,
    removed: result.removedEventIds.length,
    tombstoned: result.tombstonedEventIds.length,
    unresolved: result.unresolvedSeries.length,
    remindersCleared: reminders.cleared,
    remindersPaused: reminders.paused,
  };
}

export function useImportSchedule() {
  const queryClient = useQueryClient();

  return useMutation<ImportResult, Error, ImportInput>({
    mutationFn: runScheduleImport,
    onSuccess: (_data, { conventionId }) => {
      queryClient.invalidateQueries({ queryKey: ["events", conventionId] });
    },
  });
}
