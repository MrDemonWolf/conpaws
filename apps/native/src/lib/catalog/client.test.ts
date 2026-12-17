import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NetworkError,
  ScheduleFetchCancelledError,
} from "@/lib/sched-extractor";

const { fetchStreaming } = vi.hoisted(() => ({ fetchStreaming: vi.fn() }));

vi.mock("@/lib/bounded-response", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bounded-response")>()),
  fetchStreaming,
}));

import {
  CatalogNotFoundError,
  CatalogUnavailableError,
  catalogEditionUrl,
  catalogScheduleUrl,
  fetchCatalogEdition,
  fetchCatalogList,
  fetchCatalogSchedule,
} from "./client";
import { httpCatalogSource } from "./source";

const edition = {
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
  revision: 1,
  sessionCount: 0,
  sessions: [],
};

function response(status: number, body: unknown) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.useRealTimers();
  fetchStreaming.mockReset();
});

afterEach(() => vi.useRealTimers());

describe("catalog HTTP client", () => {
  it("fetches and validates the list with the JSON accept header", async () => {
    fetchStreaming.mockResolvedValue(
      response(200, { version: 1, conventions: [edition] }),
    );

    await expect(fetchCatalogList()).resolves.toEqual([
      { ...edition, providedBy: "conpaws_staff" },
    ]);
    expect(fetchStreaming).toHaveBeenCalledWith(
      "https://api.conpaws.com/v1/conventions",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("reads one edition from its slug URL, not the index", async () => {
    const { sessionCount: _sessionCount, ...detail } = edition;
    fetchStreaming.mockResolvedValueOnce(
      response(200, { version: 1, convention: detail }),
    );

    await expect(fetchCatalogEdition("sample/con")).resolves.toEqual({
      ...detail,
      sessionCount: detail.sessions.length,
      providedBy: "conpaws_staff",
    });
    expect(catalogEditionUrl("sample/con")).toBe(
      "https://api.conpaws.com/v1/conventions/sample%2Fcon",
    );
    expect(fetchStreaming).toHaveBeenCalledTimes(1);
    expect(fetchStreaming).toHaveBeenCalledWith(
      catalogEditionUrl("sample/con"),
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("treats a missing slug as absent and still throws from the raw read", async () => {
    fetchStreaming.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(fetchCatalogEdition("missing")).rejects.toBeInstanceOf(
      CatalogNotFoundError,
    );

    fetchStreaming.mockResolvedValueOnce(response(404, { error: "not_found" }));
    await expect(httpCatalogSource.edition("missing")).resolves.toBeNull();
    expect(fetchStreaming.mock.calls[1][0]).toBe(
      "https://api.conpaws.com/v1/conventions/missing",
    );
  });

  it("uses encoded slugs for schedule requests", async () => {
    fetchStreaming.mockResolvedValue(
      response(200, {
        version: 1,
        conventionId: "edition-1",
        slug: "sample/con",
        revision: 1,
        timezone: "America/New_York",
        status: "complete",
        sessions: [],
      }),
    );

    await fetchCatalogSchedule("sample/con");
    expect(catalogScheduleUrl("sample/con")).toBe(
      "https://api.conpaws.com/v1/conventions/sample%2Fcon/schedule",
    );
    expect(fetchStreaming.mock.calls[0][0]).toBe(
      catalogScheduleUrl("sample/con"),
    );
  });

  it("uses the immutable edition URL and falls back to an exact legacy revision", async () => {
    const schedule = {
      version: 1,
      conventionId: edition.id,
      slug: edition.slug,
      revision: 1,
      timezone: edition.timezone,
      status: edition.scheduleStatus,
      sessions: [],
    };
    expect(catalogScheduleUrl(edition.slug, edition.id, 1)).toBe(
      "https://api.conpaws.com/v1/editions/edition-1/schedule/1",
    );
    fetchStreaming.mockResolvedValueOnce(response(200, schedule));
    await expect(
      fetchCatalogSchedule(edition.slug, {
        conventionId: edition.id,
        revision: 1,
      }),
    ).resolves.toEqual({ ...schedule, providedBy: "conpaws_staff" });
    expect(fetchStreaming.mock.calls[0][0]).toBe(
      catalogScheduleUrl(edition.slug, edition.id, 1),
    );
    fetchStreaming
      .mockResolvedValueOnce(response(404, {}))
      .mockResolvedValueOnce(response(200, schedule));
    await expect(
      fetchCatalogSchedule(edition.slug, {
        conventionId: edition.id,
        revision: 1,
      }),
    ).resolves.toEqual({ ...schedule, providedBy: "conpaws_staff" });
    expect(fetchStreaming.mock.calls[2][0]).toBe(
      catalogScheduleUrl(edition.slug),
    );
    fetchStreaming
      .mockResolvedValueOnce(response(405, {}))
      .mockResolvedValueOnce(response(200, schedule));
    await expect(
      fetchCatalogSchedule(edition.slug, {
        conventionId: edition.id,
        revision: 1,
      }),
    ).resolves.toEqual({ ...schedule, providedBy: "conpaws_staff" });
    fetchStreaming
      .mockResolvedValueOnce(response(404, {}))
      .mockResolvedValueOnce(response(200, { ...schedule, revision: 2 }));
    await expect(
      fetchCatalogSchedule(edition.slug, {
        conventionId: edition.id,
        revision: 1,
      }),
    ).rejects.toBeInstanceOf(CatalogNotFoundError);
  });

  it("skips one invalid index entry and derives legacy session counts", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { sessionCount, ...legacy } = edition;
    fetchStreaming.mockResolvedValueOnce(
      response(200, {
        version: 1,
        conventions: [
          legacy,
          { ...edition, slug: "bad", availability: "cancelled" },
        ],
      }),
    );
    await expect(fetchCatalogList()).resolves.toEqual([
      { ...legacy, sessionCount: 0, providedBy: "conpaws_staff" },
    ]);
    expect(errors).toHaveBeenCalledTimes(1);
    errors.mockRestore();
  });

  it("keeps unknown provider values as staff for lists and schedules", async () => {
    fetchStreaming.mockResolvedValueOnce(
      response(200, {
        version: 1,
        conventions: [{ ...edition, providedBy: "future-source" }],
      }),
    );
    await expect(fetchCatalogList()).resolves.toMatchObject([
      { providedBy: "conpaws_staff" },
    ]);
    fetchStreaming.mockResolvedValueOnce(
      response(200, {
        version: 1,
        conventionId: edition.id,
        slug: edition.slug,
        revision: 1,
        timezone: edition.timezone,
        status: edition.scheduleStatus,
        sessions: [],
        providedBy: "future-source",
      }),
    );
    await expect(fetchCatalogSchedule(edition.slug)).resolves.toMatchObject({
      providedBy: "conpaws_staff",
    });
  });

  it("distinguishes not-found and unavailable responses", async () => {
    fetchStreaming.mockResolvedValueOnce(response(404, {}));
    await expect(fetchCatalogSchedule("missing")).rejects.toBeInstanceOf(
      CatalogNotFoundError,
    );

    fetchStreaming.mockResolvedValueOnce(response(503, {}));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );

    fetchStreaming.mockResolvedValueOnce(response(500, {}));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );
  });

  it("rejects malformed JSON and response shapes", async () => {
    fetchStreaming.mockResolvedValueOnce(response(200, "{"));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );

    fetchStreaming.mockResolvedValueOnce(response(200, { version: 2 }));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );

    fetchStreaming.mockResolvedValueOnce(new Response(null, { status: 200 }));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(
      CatalogUnavailableError,
    );
  });

  it("maps fetch failures and the 30 second timeout to NetworkError", async () => {
    fetchStreaming.mockRejectedValueOnce(new Error("network down"));
    await expect(fetchCatalogList()).rejects.toBeInstanceOf(NetworkError);

    vi.useFakeTimers();
    fetchStreaming.mockImplementation(
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          options.signal.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          }),
        ),
    );
    const pending = fetchCatalogList();
    const assertion = expect(pending).rejects.toBeInstanceOf(NetworkError);
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it("treats caller cancellation separately from a network failure", async () => {
    fetchStreaming.mockImplementation(
      (_url: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          options.signal.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          }),
        ),
    );
    const controller = new AbortController();
    const pending = fetchCatalogList({ signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(ScheduleFetchCancelledError);
  });
});
