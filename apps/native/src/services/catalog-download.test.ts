import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Convention } from "@/db/schema";
import {
  CatalogNotFoundError,
  CatalogUnavailableError,
} from "@/lib/catalog/client";
import type { CatalogEdition, CatalogSchedule } from "@/lib/catalog/types";
import {
  NetworkError,
  ScheduleFetchCancelledError,
} from "@/lib/sched-extractor";
import {
  type CatalogDownloadDeps,
  downloadCatalogEdition,
} from "./catalog-download";

const { setScheduleAllCategories } = vi.hoisted(() => ({
  setScheduleAllCategories: vi.fn(),
}));

vi.mock("@/lib/schedule-refresh-storage", () => ({
  setScheduleAllCategories,
}));
vi.mock("@/lib/catalog/client", () => ({
  CatalogNotFoundError: class CatalogNotFoundError extends Error {},
  CatalogUnavailableError: class CatalogUnavailableError extends Error {},
  catalogScheduleUrl: (slug: string) => `https://catalog.test/${slug}/schedule`,
}));
vi.mock("@/lib/sched-extractor", () => ({
  NetworkError: class NetworkError extends Error {},
  ScheduleFetchCancelledError: class ScheduleFetchCancelledError extends Error {},
}));
vi.mock("@/lib/error-reporting", () => ({ reportError: vi.fn() }));

const edition: CatalogEdition & { sessions: CatalogSchedule["sessions"] } = {
  id: "edition-1",
  slug: "sample-con",
  name: "Sample Con",
  acronym: "SC",
  city: "Sample Harbor",
  region: "Sample Region",
  country: "Sample Country",
  startsOn: "2026-10-20",
  endsOn: "2026-10-22",
  timezone: "America/New_York",
  venue: "Sample Hall",
  availability: "unknown",
  scheduleStatus: "complete",
  revision: 2,
  sessionCount: 1,
  sessions: [
    {
      id: "panel-1",
      title: "Opening panel",
      description: "",
      room: "Main Hall",
      startsAt: "2026-10-20T10:00",
      endsAt: "2026-10-20T11:00",
      status: "scheduled",
    },
  ],
};

function harness() {
  const conventions = new Map<string, Convention>();
  const calls = {
    create: vi.fn(async (draft: { catalogSlug?: string | null }) => {
      const record = {
        id: `local-${conventions.size + 1}`,
        catalogSlug: draft.catalogSlug ?? null,
      } as Convention;
      conventions.set(record.catalogSlug ?? "", record);
      return record;
    }),
    importEvents: vi.fn(async () => ({
      added: 1,
      updated: 0,
      unresolved: 0,
      removed: 0,
      tombstoned: 0,
      remindersCleared: 0,
      remindersPaused: 0,
    })),
    update: vi.fn(async (id: string, patch: Partial<Convention>) => {
      const current = [...conventions.values()].find((row) => row.id === id);
      if (current)
        conventions.set(current.catalogSlug ?? "", { ...current, ...patch });
    }),
    remove: vi.fn(async (id: string) => {
      for (const [slug, record] of conventions) {
        if (record.id === id) conventions.delete(slug);
      }
    }),
    publishSnapshot: vi.fn(async () => true),
    refreshCaches: vi.fn(async () => undefined),
    haptic: vi.fn(),
  };
  const deps: CatalogDownloadDeps = {
    getByCatalogSlug: async (slug) => conventions.get(slug),
    createConvention: calls.create,
    importEvents: calls.importEvents,
    updateConvention: calls.update,
    removeConvention: calls.remove,
    publishSnapshot: calls.publishSnapshot,
    refreshCaches: calls.refreshCaches,
    haptic: calls.haptic,
  };
  return { deps, calls, conventions };
}

const schedule: CatalogSchedule = {
  version: 1,
  conventionId: edition.id,
  slug: edition.slug,
  revision: edition.revision,
  timezone: edition.timezone,
  status: edition.scheduleStatus,
  sessions: edition.sessions,
};

beforeEach(() => {
  vi.clearAllMocks();
  setScheduleAllCategories.mockResolvedValue(undefined);
});

describe("downloadCatalogEdition", () => {
  it("stores the schedule provider and official URL for offline display", async () => {
    const { deps, calls } = harness();
    const source = {
      kind: "fixture" as const,
      list: async () => [edition],
      edition: async () => null,
      schedule: async () => ({
        ...schedule,
        providedBy: "organizer" as const,
        officialUrl: "https://organizer.example/",
      }),
    };
    await downloadCatalogEdition({ edition, source }, deps);
    expect(calls.create).toHaveBeenCalledWith(
      expect.objectContaining({
        providedBy: "organizer",
        officialUrl: "https://organizer.example/",
      }),
    );
  });

  it("keeps catalog dates when a newer partial schedule only covers one day", async () => {
    const { deps, calls, conventions } = harness();
    const source = {
      kind: "fixture" as const,
      list: async () => [edition],
      edition: async () => null,
      schedule: vi
        .fn()
        .mockResolvedValueOnce(schedule)
        .mockResolvedValueOnce({ ...schedule, revision: 3, status: "partial" }),
    };

    const first = await downloadCatalogEdition({ edition, source }, deps);
    const second = await downloadCatalogEdition(
      {
        edition: { ...edition, revision: 3, scheduleStatus: "partial" },
        source,
      },
      deps,
    );

    expect(first).toMatchObject({
      ok: true,
      conventionId: "local-1",
      created: true,
    });
    expect(second).toMatchObject({
      ok: true,
      conventionId: "local-1",
      created: false,
    });
    expect(conventions.size).toBe(1);
    expect(calls.create).toHaveBeenCalledTimes(1);
    expect(calls.create).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: edition.startsOn,
        endDate: edition.endsOn,
      }),
    );
    expect(calls.importEvents).toHaveBeenCalledTimes(2);
    expect(calls.update).toHaveBeenCalledWith(
      "local-1",
      expect.objectContaining({
        catalogSlug: edition.slug,
        catalogRevision: 3,
        providedBy: "conpaws_staff",
        officialUrl: null,
        startDate: edition.startsOn,
        endDate: edition.endsOn,
      }),
    );
    expect(setScheduleAllCategories).toHaveBeenCalledWith("local-1", true);
    expect(source.schedule).toHaveBeenCalledTimes(2);
    expect(source.schedule).toHaveBeenNthCalledWith(
      1,
      edition.slug,
      undefined,
      edition.revision,
      edition.id,
    );
  });

  it("rejects a schedule from a different convention", async () => {
    const { deps, calls } = harness();
    const source = {
      kind: "http" as const,
      list: async () => [edition],
      edition: async () => null,
      schedule: async () => ({ ...schedule, conventionId: "different" }),
    };
    expect(await downloadCatalogEdition({ edition, source }, deps)).toEqual({
      ok: false,
      reason: "unavailable",
    });
    expect(calls.importEvents).not.toHaveBeenCalled();
  });

  it("publishes the widget snapshot after a first download", async () => {
    // Nothing else republishes a catalog download: the screen runs it outside
    // a mutation and the convention screen it opens finds the same revision.
    // Without this the widget and Watch miss the new convention until the app
    // next comes to the foreground.
    const { deps, calls } = harness();

    const result = await downloadCatalogEdition(
      {
        edition,
        source: {
          kind: "fixture",
          list: async () => [edition],
          edition: async () => null,
          schedule: async () => schedule,
        },
      },
      deps,
    );

    expect(result).toMatchObject({ ok: true, created: true });
    expect(calls.publishSnapshot).toHaveBeenCalledTimes(1);
    expect(calls.publishSnapshot.mock.invocationCallOrder[0]).toBeGreaterThan(
      calls.importEvents.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it.each([
    ["network", new NetworkError("offline")],
    ["not-found", new CatalogNotFoundError()],
    ["unavailable", new CatalogUnavailableError()],
    ["cancelled", new ScheduleFetchCancelledError()],
  ] as const)("maps %s download errors", async (reason, error) => {
    const { deps } = harness();
    const source = {
      kind: "http" as const,
      list: async () => [edition],
      edition: async () => null,
      schedule: async () => {
        throw error;
      },
    };
    const result = await downloadCatalogEdition(
      { edition: { ...edition, sessionCount: 0 }, source },
      deps,
    );
    expect(result).toEqual({ ok: false, reason });
  });

  it("does not import when the schedule is not released or the write fails", async () => {
    const { deps, calls } = harness();
    const notReleased = await downloadCatalogEdition(
      {
        edition: {
          ...edition,
          scheduleStatus: "not-released",
          sessionCount: 0,
        },
        source: {
          kind: "fixture",
          list: async () => [],
          edition: async () => null,
          schedule: async () => schedule,
        },
      },
      deps,
    );
    expect(notReleased).toEqual({ ok: false, reason: "unavailable" });
    expect(calls.importEvents).not.toHaveBeenCalled();

    calls.importEvents.mockRejectedValue(new Error("write failed"));
    const failed = await downloadCatalogEdition(
      {
        edition,
        source: {
          kind: "fixture",
          list: async () => [],
          edition: async () => null,
          schedule: async () => schedule,
        },
      },
      deps,
    );
    expect(failed).toEqual({ ok: false, reason: "import-failed" });
    expect(calls.create).toHaveBeenCalledTimes(1);
    expect(calls.remove).toHaveBeenCalledWith("local-1");
  });
});
