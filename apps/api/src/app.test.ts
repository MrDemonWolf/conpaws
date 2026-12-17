import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import type { Bindings } from "./bindings";
import { fakeD1, snapshot } from "./test-support";

function env(bindings: Partial<Bindings> = {}): Bindings {
  return bindings;
}

describe("api.conpaws.com", () => {
  const app = createApp();

  it("answers the health probe without caching", async () => {
    const response = await app.request("/health", {}, env());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("serves the published list under /v1 with edge caching and open CORS", async () => {
    const { database } = fakeD1([{ snapshot_json: JSON.stringify(snapshot) }]);
    const response = await app.request(
      "/v1/conventions",
      { headers: { Origin: "https://conpaws.com" } },
      env({ CATALOG_DB: database as unknown as D1Database }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      version: number;
      conventions: Array<{ slug: string }>;
    };
    expect(body.version).toBe(1);
    expect(body.conventions.map((item) => item.slug)).toEqual(["demo-con"]);
    expect(response.headers.get("cache-control")).toContain("s-maxage=30");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("keeps 139 conventions with 600 sessions under 256 KB", async () => {
    const rows = Array.from({ length: 139 }, (_, number) => {
      const large = {
        ...snapshot,
        id: `id-${number}`,
        slug: `con-${number}`,
        sessions: Array.from({ length: 600 }, (_, session) => ({
          ...snapshot.sessions[0],
          id: `session-${session}`,
        })),
      };
      const { sessions, ...metadata } = large;
      return {
        snapshot_json: JSON.stringify(large),
        index_json: JSON.stringify({
          ...metadata,
          sessionCount: sessions.length,
        }),
      };
    });
    const { database } = fakeD1(rows);
    const response = await app.request(
      "/v1/conventions",
      {},
      env({ CATALOG_DB: database as unknown as D1Database }),
    );
    const body = await response.text();
    expect(new TextEncoder().encode(body).length).toBeLessThan(256 * 1024);
    expect(JSON.parse(body).conventions).toHaveLength(139);
    expect(
      JSON.parse(body).conventions.every(
        (item: { sessions: unknown[]; sessionCount: number }) =>
          item.sessions.length === 0 && item.sessionCount === 600,
      ),
    ).toBe(true);
  });

  it.each([
    { published: undefined, expected: "conpaws_staff" },
    { published: "organizer", expected: "organizer" },
  ])(
    "serves immutable revision-keyed schedules credited to $expected",
    async ({ published, expected }) => {
      const { database } = fakeD1([], {
        snapshot_json: JSON.stringify({ ...snapshot, providedBy: published }),
      });
      const bindings = env({ CATALOG_DB: database as unknown as D1Database });
      const path = "/v1/editions/demo-id/schedule/2";
      const response = await app.request(path, {}, bindings);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        revision: 2,
        providedBy: expected,
        officialUrl: snapshot.officialUrl,
      });
      expect(response.headers.get("cache-control")).toContain("immutable");
      expect((await app.request(`${path}?x=1`, {}, bindings)).status).toBe(400);
    },
  );

  it("rejects invalid revision keys and encoded aliases before D1", async () => {
    const { database, calls } = fakeD1([]);
    const bindings = env({ CATALOG_DB: database as unknown as D1Database });
    for (const path of [
      "/v1/editions/demo-id/schedule/0",
      "/v1/editions/demo-id/schedule/01",
      "/v1/editions/demo-id/schedule/9007199254740993",
      "/v1/editions/demo-id/schedule/%32",
      "/v1/editions/%64emo-id/schedule/2",
      "/v1/conventions/demo%2Dcon",
      "/v1/conventions/demo%2Dcon/schedule",
    ])
      expect((await app.request(path, {}, bindings)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("serves one edition and its schedule by published slug", async () => {
    const { database } = fakeD1([], {
      snapshot_json: JSON.stringify(snapshot),
    });
    const bindings = env({ CATALOG_DB: database as unknown as D1Database });

    const edition = await app.request("/v1/conventions/demo-con", {}, bindings);
    expect(edition.status).toBe(200);
    expect(
      ((await edition.json()) as { convention: { id: string } }).convention.id,
    ).toBe("demo-id");

    const schedule = await app.request(
      "/v1/conventions/demo-con/schedule",
      {},
      bindings,
    );
    expect(schedule.status).toBe(200);
    const body = (await schedule.json()) as {
      slug: string;
      revision: number;
      status: string;
      sessions: Array<{ id: string }>;
    };
    expect(body).toMatchObject({
      slug: "demo-con",
      revision: 2,
      status: "partial",
    });
    expect(body.sessions.map((session) => session.id)).toEqual(["event-one"]);
    expect(body).not.toHaveProperty("providedBy");
    expect(body).not.toHaveProperty("officialUrl");
  });

  it("returns 404 for an unpublished slug and 503 without the catalog binding", async () => {
    const { database } = fakeD1([]);
    const missing = await app.request(
      "/v1/conventions/nobody",
      {},
      env({ CATALOG_DB: database as unknown as D1Database }),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
    expect(missing.headers.get("cache-control")).toContain("s-maxage=30");

    const unavailable = await app.request("/v1/conventions", {}, env());
    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({ error: "catalog_unavailable" });
    expect(unavailable.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects malformed and oversized slugs before querying D1", async () => {
    const { database, calls } = fakeD1([]);
    const bindings = env({ CATALOG_DB: database as unknown as D1Database });

    for (const path of [
      "/v1/conventions/a",
      "/v1/conventions/UPPERCASE",
      "/v1/conventions/sample--con",
      "/v1/conventions/sample%2Fcon/schedule",
      `/v1/conventions/${"a".repeat(97)}/schedule`,
    ]) {
      const response = await app.request(path, {}, bindings);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: "not_found" });
    }

    expect(calls).toEqual([]);
  });

  it("rejects query variants before they can bypass the cache and query D1", async () => {
    const { database, calls } = fakeD1([]);
    const bindings = env({ CATALOG_DB: database as unknown as D1Database });

    for (const path of [
      "/v1/conventions?ignored=1",
      "/v1/conventions/nobody?ignored=1",
      "/v1/conventions/nobody/schedule?ignored=1",
      "/v1/conventions/demo%2Dcon?ignored=1",
    ]) {
      const response = await app.request(path, {}, bindings);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: "invalid_request" });
      expect(response.headers.get("cache-control")).toBe("no-store");
    }

    expect(calls).toEqual([]);
  });

  it("tags the list, convention, and schedule, including cached 404s", async () => {
    const published = fakeD1([{ snapshot_json: JSON.stringify(snapshot) }], {
      snapshot_json: JSON.stringify(snapshot),
    });
    const bindings = env({
      CATALOG_DB: published.database as unknown as D1Database,
    });
    const list = await app.request("/v1/conventions", {}, bindings);
    expect(list.headers.get("cache-tag")).toBe("catalog-index");

    const edition = await app.request("/v1/conventions/demo-con", {}, bindings);
    expect(edition.headers.get("cache-tag")).toBe("demo-id,demo-con");

    const schedule = await app.request(
      "/v1/conventions/demo-con/schedule",
      {},
      bindings,
    );
    expect(schedule.headers.get("cache-tag")).toBe("demo-id,demo-con");

    const revision = await app.request(
      "/v1/editions/demo-id/schedule/2",
      {},
      bindings,
    );
    expect(revision.status).toBe(200);
    expect(revision.headers.get("cache-tag")).toBe("demo-id,demo-con");

    const missing = fakeD1([]);
    const missingBindings = env({
      CATALOG_DB: missing.database as unknown as D1Database,
    });
    for (const path of [
      "/v1/conventions/nobody",
      "/v1/conventions/nobody/schedule",
    ]) {
      const response = await app.request(path, {}, missingBindings);
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-tag")).toBe("nobody");
    }
    const missingRevision = await app.request(
      "/v1/editions/demo-id/schedule/2",
      {},
      missingBindings,
    );
    expect(missingRevision.status).toBe(404);
    expect(missingRevision.headers.get("cache-tag")).toBe("demo-id");

    const rejected = await app.request(
      "/v1/conventions/UPPERCASE",
      {},
      missingBindings,
    );
    expect(rejected.status).toBe(404);
    expect(rejected.headers.get("cache-tag")).toBe("UPPERCASE");

    const invalid = await app.request(
      "/v1/conventions?ignored=1",
      {},
      missingBindings,
    );
    expect(invalid.headers.get("cache-tag")).toBeNull();
    const health = await app.request("/health", {}, env());
    expect(health.headers.get("cache-tag")).toBeNull();
  });

  it("keeps catalog URL checks scoped to reads of known routes", async () => {
    const path = "/v1/conventions?ignored=1";
    const head = await app.request(path, { method: "HEAD" }, env());
    expect(head.status).toBe(400);
    expect(await head.text()).toBe("");
    const preflight = await app.request(path, { method: "OPTIONS" }, env());
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toBe(
      "GET,HEAD,OPTIONS",
    );

    for (const response of [
      await app.request(path, { method: "POST" }, env()),
      await app.request("/v1/unknown?ignored=1", {}, env()),
      await app.request("/api/v1/conventions", {}, env()),
    ]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });
});
