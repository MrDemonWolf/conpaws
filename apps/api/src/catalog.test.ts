import { describe, expect, it, vi } from "vitest";
import { createTestCatalog } from "../../admin/src/test/d1-sqlite";
import {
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
    expect(result[0]).not.toHaveProperty("officialUrl");
    expect(result[0]).not.toHaveProperty("sourceVerifiedAt");
    expect(result[0]).not.toHaveProperty("sessions");
    expect(calls[0]?.sql).toContain("c.published_revision = r.revision");
    expect(calls[0]?.sql).toContain("c.status = 'published'");
    expect(calls[0]?.sql).toContain("c.published_slug IS NOT NULL");
    expect(calls[0]?.sql).toContain(
      "c.published_slug = json_extract(r.index_json, '$.slug')",
    );
    expect(calls[0]?.sql).toContain("r.index_json");
    expect(calls[0]?.sql).not.toContain("r.snapshot_json");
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
