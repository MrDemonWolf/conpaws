import * as conventionsRepo from "@/db/repositories/conventions";
import * as eventsRepo from "@/db/repositories/events";
import { reportError } from "@/lib/error-reporting";
import { recordReminderReconciliation } from "@/lib/reminder-notice";
import {
  cancelConventionReminders,
  reconcileEventReminders,
  withReminderLock,
} from "./notifications";

/**
 * Archives the convention and cancels its OS reminders in one locked step.
 *
 * The saved reminder choices stay on the rows for Unarchive. A launch
 * reconcile that already read those rows would otherwise re-file the
 * requests after this cancel, and an archived convention would still notify.
 */
export async function archiveConvention(id: string): Promise<void> {
  await withReminderLock(async () => {
    const eventIds = await eventsRepo.getIdsByConventionId(id);
    await conventionsRepo.archive(id);
    await cancelConventionReminders(eventIds);
  });
}

/**
 * Deletes the convention and cancels its OS reminders in one locked step.
 * Cascade removes the rows. A reconcile that read them first would re-file
 * notifications for events that no longer exist.
 */
export async function removeConvention(id: string): Promise<void> {
  await withReminderLock(async () => {
    const eventIds = await eventsRepo.getIdsByConventionId(id);
    await conventionsRepo.remove(id);
    await cancelConventionReminders(eventIds);
  });
}

/**
 * Archive cancelled the convention's OS reminders but kept the saved choices,
 * so unarchiving re-arms them now. Left to the next foreground reconcile, a
 * reminder due before the user reopens the app would never fire.
 */
export async function unarchiveConvention(id: string): Promise<void> {
  await conventionsRepo.unarchive(id);
  // Unarchiving already succeeded; reporting rather than throwing keeps the
  // "could not unarchive" alert honest. The next foreground reconcile retries.
  await reconcileEventReminders()
    .then(recordReminderReconciliation)
    .catch((error) => reportError(error, { scope: "reminders.unarchive" }));
}
