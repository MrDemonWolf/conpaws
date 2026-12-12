import { describe, expect, it, vi } from "vitest";
import { createTestCatalog } from "../../admin/src/test/d1-sqlite";
import {
  getPublishedRevisionSnapshot,
  getPublishedSnapshot,
  listPublishedSnapshots,
  parsePublicSnapshot,
} from "./catalog";
import { fakeD1, snapshot } from "./test-support";

describe("published convention data", () => {
  it("returns only the current published snapshot rows and strips private fields", async () => {
    const { database, calls } = fakeD1([
      { snapshot_json: JSON.stringify(snapshot) },
    ]);

    const result = await listPublishedSnapshots(database);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      officialUrl: snapshot.officialUrl,
      providedBy: "conpaws_staff",
    });
    expect(result[0]).not.toHaveProperty("sourceVerifiedAt");
    expect(result[0]).not.toHaveProperty("sessions");
    expect(calls[0]?.sql).toContain("c.published_revision = r.revision");
    expect(calls[0]?.sql).toContain("c.status = 'published'");
    expect(calls[0]?.sql).toContain("c.published_slug IS NOT NULL");
    expect(calls[0]?.sql).toContain(
      "c.published_slug = json_extract(r.index_json, '$.slug')",
    );
    expect(calls[0]?.sql).toContain("r.index_json");
    expect(calls[0]?.sql).toContain(
      "CASE WHEN r.index_json IS NULL THEN r.snapshot_json END",
    );
    expect(calls[0]?.sql).not.toContain("c.official_url");
  });

  it("looks up by the unique current published slug", async () => {
    const { database, calls } = fakeD1([], {
      snapshot_json: JSON.stringify(snapshot),
    });

    const result = await getPublishedSnapshot(database, "demo-con");

    expect(result?.slug).toBe("demo-con");
    expect(calls[0]?.values).toEqual(["demo-con"]);
    expect(calls[0]?.sql).toContain("c.published_slug = ?");
    expect(calls[0]?.sql).not.toContain(
      "json_extract(r.snapshot_json, '$.slug')",
    );
    expect(calls[0]?.sql).not.toContain("c.slug");
  });

  it("validates a full program without constructing a formatter per event", () => {
    const sessions = Array.from({ length: 100 }, (_, index) => ({
      ...snapshot.sessions[0],
      id: `event-${index}`,
    }));
    const formatter = vi.spyOn(Intl, "DateTimeFormat");
    try {
      const result = parsePublicSnapshot(
        JSON.stringify({ ...snapshot, sessions }),
      );
      expect(result.sessions).toHaveLength(100);
      expect(formatter.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      formatter.mockRestore();
    }
  });

  it("does not reuse a valid minute across zones or skip the end time", () => {
    const at = (timezone: string, startsAt: string, endsAt: string) =>
      parsePublicSnapshot(
        JSON.stringify({
          ...snapshot,
          timezone,
          startsOn: startsAt.slice(0, 10),
          endsOn: endsAt.slice(0, 10),
          sessions: [{ ...snapshot.sessions[0], startsAt, endsAt }],
        }),
      );
    const start = "2026-10-04T01:30";
    const end = "2026-10-04T02:15";
    expect(at("UTC", start, end).sessions).toHaveLength(1);
    expect(() => at("Australia/Lord_Howe", start, end)).toThrow(
      "public schema",
    );
    expect(
      at("Australia/Lord_Howe", start, "2026-10-04T02:30").sessions,
    ).toHaveLength(1);
    expect(
      at("America/New_York", "2026-11-01T01:10", "2026-11-01T01:40").sessions,
    ).toHaveLength(1);
    expect(() =>
      parsePublicSnapshot(
        JSON.stringify({ ...snapshot, sessions: [], timezone: "Not/AZone" }),
      ),
    ).toThrow("public schema");
  });

  it("rejects malformed stored snapshots rather than returning guessed data", () => {
    expect(() => parsePublicSnapshot("not json")).toThrow("valid JSON");
    expect(() =>
      parsePublicSnapshot(JSON.stringify({ ...snapshot, revision: -1 })),
    ).toThrow("public schema");
    expect(() =>
      parsePublicSnapshot(
        JSON.stringify({ ...snapshot, startsOn: "2030-02-31" }),
      ),
    ).toThrow("public schema");
    expect(() =>
      parsePublicSnapshot(
        JSON.stringify({ ...snapshot, endsOn: "2030-10-01" }),
      ),
    ).toThrow("public schema");
    expect(() =>
      parsePublicSnapshot(
        JSON.stringify({ ...snapshot, timezone: "Not/AZone" }),
      ),
    ).toThrow("public schema");
    expect(() =>
      parsePublicSnapshot(
        JSON.stringify({
          ...snapshot,
          sessions: [
            {
              ...snapshot.sessions[0],
              startsAt: "2026-03-08T02:30",
              endsAt: "2026-03-08T03:30",
            },
          ],
        }),
      ),
    ).toThrow("public schema");
  });

  it("serves valid editions when another stored snapshot contains unreadable JSON", async () => {
    const catalog = createTestCatalog();
    try {
      for (const [slug, snapshotJson] of [
        ["demo-con", JSON.stringify(snapshot)],
        ["incomplete", "{"],
      ] as const) {
        catalog.exec(
          `INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
           VALUES (?, ?, 'Demo', 'Demo City', 'US', '2030-10-12', '2030-10-14', 'UTC', 'https://example.test', 'published', ?, 2, 'fixture', 'fixture', 0, 0)`,
          slug,
          slug,
          slug,
        );
        catalog.exec(
          `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, index_json, summary, actor_email)
           VALUES (?, ?, 2, ?, ?, 'Fixture', 'fixture')`,
          slug,
          slug,
          snapshotJson,
          slug === "demo-con"
            ? JSON.stringify(
                (({ sessions, ...fields }) => ({
                  ...fields,
                  sessionCount: sessions.length,
                }))(snapshot),
              )
            : null,
        );
      }
      const result = await listPublishedSnapshots(catalog.database);
      expect(result.map((edition) => edition.slug)).toEqual(["demo-con"]);
    } finally {
      catalog.sqlite.close();
    }
  });

  it("serves only the current published revision by immutable convention id", async () => {
    const catalog = createTestCatalog();
    try {
      for (const [id, status, publishedSlug] of [
        ["demo-id", "published", "demo-con"],
        ["draft-id", "draft", null],
      ] as const) {
        catalog.exec(
          `INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
          VALUES (?, ?, 'Demo', 'City', 'US', '2030-10-12', '2030-10-14', 'UTC', 'https://example.test', ?, ?, 2, 'fixture', 'fixture', 0, 0)`,
          id,
          id === "demo-id" ? "demo-con" : "draft-con",
          status,
          publishedSlug,
        );
        catalog.exec(
          `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES (?, ?, 2, ?, 'Fixture', 'fixture')`,
          `${id}-2`,
          id,
          JSON.stringify({
            ...snapshot,
            id,
            slug: id === "demo-id" ? "demo-con" : "draft-con",
          }),
        );
      }
      catalog.exec(
        `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES ('demo-id-1', 'demo-id', 1, ?, 'Old', 'fixture')`,
        JSON.stringify({ ...snapshot, revision: 1 }),
      );
      expect(
        (await getPublishedRevisionSnapshot(catalog.database, "demo-id", 2))
          ?.id,
      ).toBe("demo-id");
      expect(
        await getPublishedRevisionSnapshot(catalog.database, "demo-id", 1),
      ).toBeNull();
      expect(
        await getPublishedRevisionSnapshot(catalog.database, "demo-id", 3),
      ).toBeNull();
      expect(
        await getPublishedRevisionSnapshot(catalog.database, "draft-id", 2),
      ).toBeNull();
      catalog.exec(
        `UPDATE conventions SET status = 'draft', published_slug = NULL, slug = 'old-demo-con' WHERE id = 'demo-id'`,
      );
      expect(
        await getPublishedRevisionSnapshot(catalog.database, "demo-id", 2),
      ).toBeNull();
      catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
        VALUES ('new-id', 'demo-con', 'New', 'City', 'US', '2030-10-12', '2030-10-14', 'UTC', 'https://example.test', 'published', 'demo-con', 1, 'fixture', 'fixture', 0, 0)`);
      catalog.exec(
        `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES ('new-id-1', 'new-id', 1, ?, 'New owner', 'fixture')`,
        JSON.stringify({ ...snapshot, id: "new-id", revision: 1 }),
      );
      expect(
        await getPublishedRevisionSnapshot(catalog.database, "demo-id", 2),
      ).toBeNull();
      expect(
        (await getPublishedRevisionSnapshot(catalog.database, "new-id", 1))?.id,
      ).toBe("new-id");
    } finally {
      catalog.sqlite.close();
    }
  });

  it("falls back to a snapshot when the index row is NULL", async () => {
    const catalog = createTestCatalog();
    try {
      catalog.exec(`INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, status, published_slug, published_revision, created_by, updated_by, created_at, updated_at)
        VALUES ('demo-id', 'demo-con', 'Demo', 'City', 'US', '2030-10-12', '2030-10-14', 'UTC', 'https://example.test', 'published', 'demo-con', 2, 'fixture', 'fixture', 0, 0)`);
      catalog.exec(
        `INSERT INTO convention_revisions (id, convention_id, revision, snapshot_json, summary, actor_email) VALUES ('demo-id-2', 'demo-id', 2, ?, 'Fixture', 'fixture')`,
        JSON.stringify(snapshot),
      );
      const result = await listPublishedSnapshots(catalog.database);
      expect(result).toMatchObject([{ id: "demo-id", sessionCount: 1 }]);
    } finally {
      catalog.sqlite.close();
    }
  });

  it("treats a stored snapshot the app would reject as missing", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { database } = fakeD1([], {
      snapshot_json: JSON.stringify({ ...snapshot, startsOn: "2030-02-31" }),
    });

    await expect(
      getPublishedSnapshot(database, "demo-con"),
    ).resolves.toBeNull();
    errors.mockRestore();
  });
});
