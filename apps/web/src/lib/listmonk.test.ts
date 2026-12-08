import { afterEach, describe, expect, it, vi } from "vitest";

import {
  fetchConfirmedCount,
  fetchListSubscribers,
  readListmonkConfig,
  sendDoubleOptIn,
} from "./listmonk";

const CONFIG = {
  baseUrl: "https://lists.mrdemonwolf.com",
  apiUser: "conpaws-web",
  apiToken: "token",
  listId: 3,
};

const COMPLETE_ENV = {
  LISTMONK_BASE_URL: "https://lists.mrdemonwolf.com",
  LISTMONK_API_USER: "conpaws-web",
  LISTMONK_API_TOKEN: "token",
  LISTMONK_LIST_ID: "3",
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("readListmonkConfig", () => {
  it("reads a complete configuration", () => {
    expect(readListmonkConfig(COMPLETE_ENV)).toEqual(CONFIG);
  });

  it("returns null when any part is missing", () => {
    for (const key of Object.keys(COMPLETE_ENV)) {
      const partial = { ...COMPLETE_ENV, [key]: undefined };
      expect(readListmonkConfig(partial)).toBeNull();
    }
  });

  it("returns null when the list id is not a positive integer", () => {
    for (const value of ["not-a-number", "0", "-1", "9007199254740993"]) {
      expect(
        readListmonkConfig({ ...COMPLETE_ENV, LISTMONK_LIST_ID: value }),
      ).toBeNull();
    }
  });

  it("tolerates a trailing slash on the base URL", () => {
    expect(
      readListmonkConfig({
        ...COMPLETE_ENV,
        LISTMONK_BASE_URL: "https://lists.mrdemonwolf.com/",
      })?.baseUrl,
    ).toBe("https://lists.mrdemonwolf.com");
  });

  it.each([
    "http://lists.mrdemonwolf.com",
    "https://user:password@lists.mrdemonwolf.com",
    "https://lists.example.com",
    "https://lists.mrdemonwolf.com/api",
    "https://lists.mrdemonwolf.com?redirect=https://example.com",
    "https://lists.mrdemonwolf.com#fragment",
  ])("rejects unsafe production base URL %s", (baseUrl) => {
    expect(
      readListmonkConfig({ ...COMPLETE_ENV, LISTMONK_BASE_URL: baseUrl }),
    ).toBeNull();
  });

  it.each([
    "http://localhost:9000",
    "http://127.0.0.1:9000",
    "http://[::1]:9000",
  ])(
    "permits loopback URL %s only with the local-development switch",
    (baseUrl) => {
      expect(
        readListmonkConfig({ ...COMPLETE_ENV, LISTMONK_BASE_URL: baseUrl }),
      ).toBeNull();
      expect(
        readListmonkConfig({
          ...COMPLETE_ENV,
          LISTMONK_BASE_URL: baseUrl,
          LISTMONK_ALLOW_INSECURE_LOCALHOST: "true",
        })?.baseUrl,
      ).toBe(baseUrl);
    },
  );

  it("does not let local mode allow a non-loopback host", () => {
    expect(
      readListmonkConfig({
        ...COMPLETE_ENV,
        LISTMONK_BASE_URL: "http://lists.example.com",
        LISTMONK_ALLOW_INSECURE_LOCALHOST: "true",
      }),
    ).toBeNull();
  });
});

describe("sendDoubleOptIn", () => {
  it("creates the subscriber on the waitlist list", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        Response.json({ data: { id: 7, lists: [{ id: 3 }] } }),
      );

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "Paws" }),
    ).resolves.toEqual({ ok: true });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://lists.mrdemonwolf.com/api/subscribers");
    expect((init.headers as Record<string, string>).authorization).toBe(
      "token conpaws-web:token",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      email: "person@example.com",
      name: "Paws",
      status: "enabled",
      lists: [3],
      // False is what makes listmonk send its own opt-in confirmation. Flipping
      // this to true would silently mark people confirmed without asking them.
      preconfirm_subscriptions: false,
    });
  });

  it("sends exactly one request on the happy path", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ data: { id: 7, lists: [3] } }));

    await sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" });

    // Creating the subscriber already triggers the opt-in email. A follow-up
    // /optin call here would send a second one.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects a successful response with no attached list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: { id: 7, lists: [] } }),
    );

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({
      ok: false,
      status: 200,
      detail: "configured list 3 was not attached",
    });
  });

  it("rejects a successful response attached to another list", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: { id: 7, lists: [{ id: 4 }] } }),
    );

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({
      ok: false,
      status: 200,
      detail: "configured list 3 was not attached",
    });
  });

  it("rejects a malformed successful response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("not json", { status: 200 }),
    );

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({
      ok: false,
      status: 200,
      detail: "configured list 3 was not attached",
    });
  });

  it("treats a duplicate address as already handled", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("email exists", { status: 409 }));

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({ ok: true, existing: true });

    // No lookup follow-up: resolving the subscriber would need listmonk's
    // `subscribers:sql_query` permission, which is arbitrary read SQL.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("reports a rejection with its status and body", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("invalid token", { status: 401 }),
    );

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({ ok: false, status: 401, detail: "invalid token" });
  });

  it("reports a network failure rather than throwing", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    await expect(
      sendDoubleOptIn(CONFIG, { email: "person@example.com", name: "" }),
    ).resolves.toEqual({ ok: false, status: 0, detail: "network down" });
  });
});

describe("fetchConfirmedCount", () => {
  it("reads the confirmed subscriber status for the list", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        data: { subscriber_count: 12, subscriber_statuses: { confirmed: 6 } },
      }),
    );

    await expect(fetchConfirmedCount(CONFIG)).resolves.toBe(6);

    const [url] = fetchSpy.mock.calls[0] as [string];
    expect(url).toBe("https://lists.mrdemonwolf.com/api/lists/3");
  });

  it("ignores subscriber_count, which counts unconfirmed and deleted rows", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        data: { subscriber_count: 12, subscriber_statuses: { confirmed: 6 } },
      }),
    );

    await expect(fetchConfirmedCount(CONFIG)).resolves.not.toBe(12);
  });

  it("returns null rather than zero when the count is unavailable", async () => {
    for (const response of [
      new Response("nope", { status: 500 }),
      Response.json({ data: {} }),
      Response.json({ data: { subscriber_statuses: {} } }),
    ]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
      await expect(fetchConfirmedCount(CONFIG)).resolves.toBeNull();
    }
  });

  it("returns null rather than throwing on a network failure", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));
    await expect(fetchConfirmedCount(CONFIG)).resolves.toBeNull();
  });

  it("reports a genuine zero as zero, not null", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: { subscriber_statuses: { confirmed: 0 } } }),
    );

    await expect(fetchConfirmedCount(CONFIG)).resolves.toBe(0);
  });
});

describe("fetchListSubscribers", () => {
  it("uses list status filters and paginates without SQL lookups", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        Response.json({
          data: {
            results: Array.from({ length: 100 }, (_, i) => ({
              email: `p${i}@example.com`,
            })),
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ data: { results: [{ email: "last@example.com" }] } }),
      );
    const emails = await fetchListSubscribers(CONFIG, "unsubscribed");
    expect(emails).toHaveLength(101);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    for (const [url] of fetchSpy.mock.calls) {
      const parsed = new URL(String(url));
      expect(parsed.pathname).toBe("/api/subscribers");
      expect(parsed.searchParams.get("list_id")).toBe("3");
      expect(parsed.searchParams.get("subscription_status")).toBe(
        "unsubscribed",
      );
      expect(parsed.searchParams.has("query")).toBe(false);
    }
    expect(
      new URL(String(fetchSpy.mock.calls[1]?.[0])).searchParams.get("page"),
    ).toBe("2");
  });
});
