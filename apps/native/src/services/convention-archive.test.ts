import { beforeEach, expect, it, vi } from "vitest";
import {
  archiveConvention,
  removeConvention,
  unarchiveConvention,
} from "./convention-archive";

const {
  unarchive,
  archive,
  remove,
  getIds,
  reconcile,
  cancelReminders,
  record,
  reportError,
} = vi.hoisted(() => ({
  unarchive: vi.fn(),
  archive: vi.fn(),
  remove: vi.fn(),
  getIds: vi.fn(),
  reconcile: vi.fn(),
  cancelReminders: vi.fn(),
  record: vi.fn(),
  reportError: vi.fn(),
}));
vi.mock("@/db/repositories/events", () => ({
  getIdsByConventionId: getIds,
}));
vi.mock("@/db/repositories/conventions", () => ({
  unarchive,
  archive,
  remove,
}));
vi.mock("./notifications", () => ({
  reconcileEventReminders: reconcile,
  cancelConventionReminders: cancelReminders,
  withReminderLock: (work: () => Promise<unknown>) => work(),
}));
vi.mock("@/lib/reminder-notice", () => ({
  recordReminderReconciliation: record,
}));
vi.mock("@/lib/error-reporting", () => ({ reportError }));

const reconciliation = {
  rescheduled: 1,
  cleared: 0,
  paused: 0,
  overflow: 0,
  staleCancelled: 0,
};

beforeEach(() => {
  unarchive.mockReset().mockResolvedValue(undefined);
  archive.mockReset().mockResolvedValue(undefined);
  remove.mockReset().mockResolvedValue(undefined);
  getIds.mockReset().mockResolvedValue(["event-1", "event-2"]);
  reconcile.mockReset().mockResolvedValue(reconciliation);
  cancelReminders.mockReset().mockResolvedValue(true);
  record.mockReset();
  reportError.mockReset();
});

it("re-arms the convention's saved reminders once it is unarchived", async () => {
  await unarchiveConvention("c1");

  expect(unarchive).toHaveBeenCalledWith("c1");
  // Archive cancelled the OS requests. Waiting for the next foreground to
  // re-arm them misses any reminder due before the user reopens the app.
  expect(reconcile).toHaveBeenCalledOnce();
  expect(unarchive.mock.invocationCallOrder[0]).toBeLessThan(
    reconcile.mock.invocationCallOrder[0],
  );
  expect(record).toHaveBeenCalledWith(reconciliation);
});

it("still unarchives when re-arming the reminders fails", async () => {
  const failure = new Error("notifications unavailable");
  reconcile.mockRejectedValue(failure);

  // The convention is already back, so the "could not unarchive" alert would
  // be wrong; the next foreground reconcile retries the reminders.
  await expect(unarchiveConvention("c1")).resolves.toBeUndefined();
  expect(reportError).toHaveBeenCalledWith(failure, {
    scope: "reminders.unarchive",
  });
  expect(record).not.toHaveBeenCalled();
});

it("leaves reminders alone when the convention could not be unarchived", async () => {
  unarchive.mockRejectedValue(new Error("disk full"));

  await expect(unarchiveConvention("c1")).rejects.toThrow("disk full");
  expect(reconcile).not.toHaveBeenCalled();
});

it("cancels an archived convention's reminders after the row is archived", async () => {
  await archiveConvention("c1");

  expect(archive).toHaveBeenCalledWith("c1");
  expect(cancelReminders).toHaveBeenCalledWith(["event-1", "event-2"]);
  expect(archive.mock.invocationCallOrder[0]).toBeLessThan(
    cancelReminders.mock.invocationCallOrder[0],
  );
});

it("does not cancel reminders when archiving fails", async () => {
  archive.mockRejectedValue(new Error("disk full"));

  await expect(archiveConvention("c1")).rejects.toThrow("disk full");
  expect(cancelReminders).not.toHaveBeenCalled();
});

it("cancels a deleted convention's reminders after the rows are gone", async () => {
  await removeConvention("c1");

  expect(remove).toHaveBeenCalledWith("c1");
  expect(cancelReminders).toHaveBeenCalledWith(["event-1", "event-2"]);
  expect(remove.mock.invocationCallOrder[0]).toBeLessThan(
    cancelReminders.mock.invocationCallOrder[0],
  );
});
