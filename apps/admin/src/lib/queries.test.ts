import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogSchema } from "../db/schema";
import {
  addMember,
  createTestCatalog,
  type TestCatalog,
} from "../test/d1-sqlite";
import { getCatalogDb } from "./db";
import {
  getConventionWithSessions,
  getConventionWorkspace,
  getDashboardData,
  getRecentActivity,
} from "./queries";

vi.mock("./db", () => ({ getCatalogDb: vi.fn() }));

const OWNER = { kind: "platform", role: "owner" } as const;
const EDITOR = { kind: "platform", role: "editor" } as const;

describe("activity visibility", () => {
  let catalog: TestCatalog;
  beforeEach(() => {
    catalog = createTestCatalog();
    vi.mocked(getCatalogDb).mockResolvedValue(
      drizzle(catalog.database, { schema: catalogSchema }),
    );
    addMember(catalog, "owner@example.test", "owner");
    catalog.exec("UPDATE admin_members SET display_name = 'North Star'");
    const entries = [
      ["convention.created", "convention"],
      ["schedule_event.created", "convention"],
      ["admin.invited", "admin_invite"],
      ["admin.signed-in", "admin_member"],
      ["admin.role-updated", "admin_member"],
      ["other.change", "future_resource"],
    ];
    for (const [index, [action, resourceType]] of entries.entries()) {
      catalog.exec(
        "INSERT INTO audit_log (id, actor_email, action, resource_type, resource_id, summary, created_at) VALUES (?, 'owner@example.test', ?, ?, 'target', 'detail', ?)",
        String(index),
        action,
        resourceType,
        index,
      );
    }
  });
  afterEach(() => catalog.sqlite.close());

  it("returns only catalog edits to editors on both screens and preserves the actor", async () => {
    const activity = await getRecentActivity(EDITOR);
    const { recent } = await getDashboardData(EDITOR);
    for (const entries of [activity, recent]) {
      expect(entries.map((row) => row.action)).toEqual([
        "schedule_event.created",
        "convention.created",
      ]);
      expect(entries[0]).toMatchObject({
        actorEmail: "owner@example.test",
        actorDisplayName: "North Star",
      });
    }
  });

  it("keeps all activity for owners and omits only sign-ins from their overview", async () => {
    const activity = await getRecentActivity(OWNER);
    const { recent } = await getDashboardData(OWNER);
    expect(activity.map((row) => row.action)).toEqual([
      "other.change",
      "admin.role-updated",
      "admin.signed-in",
      "admin.invited",
      "schedule_event.created",
      "convention.created",
    ]);
    expect(recent).toEqual(
      activity.filter((row) => row.action !== "admin.signed-in"),
    );
  });
});

it("lists five ongoing or future published conventions using each local end date", async () => {
  const catalog = createTestCatalog();
  try {
    const db = drizzle(catalog.database, { schema: catalogSchema });
    vi.mocked(getCatalogDb).mockResolvedValue(db);
    const makeConvention = (
      id: string,
      startsOn: string,
      endsOn: string,
      timezone = "UTC",
      status: "draft" | "published" | "archived" = "published",
    ) => ({
      id,
      slug: id,
      name: id,
      startsOn,
      endsOn,
      timezone,
      status,
      city: "Sample City",
      country: "US",
      officialUrl: "https://example.test",
      createdBy: "fixture",
      updatedBy: "fixture",
      createdAt: 1,
      updatedAt: 1,
    });
    await db
      .insert(catalogSchema.conventions)
      .values([
        ...Array.from({ length: 6 }, (_, i) =>
          makeConvention(`past-${i}`, "2026-10-01", "2026-10-02"),
        ),
        makeConvention(
          "ended-in-tokyo",
          "2026-11-26",
          "2026-11-28",
          "Asia/Tokyo",
        ),
        makeConvention(
          "ongoing-in-hawaii",
          "2026-11-26",
          "2026-11-28",
          "Pacific/Honolulu",
        ),
        makeConvention(
          "unpublished",
          "2026-11-27",
          "2026-12-01",
          "UTC",
          "draft",
        ),
        makeConvention(
          "archived",
          "2026-11-27",
          "2026-12-01",
          "UTC",
          "archived",
        ),
        ...["05", "04", "03", "02", "01"].map((day) =>
          makeConvention(`next-${day}`, `2026-12-${day}`, `2026-12-${day}`),
        ),
      ]);
    const { upcoming, published } = await getDashboardData(
      EDITOR,
      new Date("2026-11-29T05:00:00Z"),
    );
    expect(published).toBe(13);
    expect(upcoming.map((row) => row.id)).toEqual([
      "ongoing-in-hawaii",
      "next-01",
      "next-02",
      "next-03",
      "next-04",
    ]);
  } finally {
    catalog.sqlite.close();
  }
});

describe("convention workspace reads", () => {
  let catalog: TestCatalog;
  beforeEach(() => {
    catalog = createTestCatalog();
    vi.mocked(getCatalogDb).mockResolvedValue(
      drizzle(catalog.database, { schema: catalogSchema }),
    );
    catalog.exec(
      `INSERT INTO conventions (
        id, slug, name, city, country, starts_on, ends_on, timezone,
        official_url, status, published_revision, published_slug,
        created_by, updated_by, created_at, updated_at
      ) VALUES (
        'con', 'pawcon', 'Paw Con', 'Austin', 'US', '2030-10-12', '2030-10-14',
        'America/Chicago', 'https://example.com', 'published', 2, 'pawcon',
        'editor', 'editor', 1, 1
      )`,
    );
    catalog.exec(
      `INSERT INTO schedule_events (
        id, convention_id, title, starts_at, ends_at, updated_by, updated_at
      ) VALUES (
        'event', 'con', 'Opening', '2030-10-12T10:00', '2030-10-12T11:00',
        'editor', 1
      )`,
    );
    catalog.exec(
      `INSERT INTO convention_revisions (
        id, convention_id, revision, snapshot_json, index_json, source_url,
        source_verified_at, summary, actor_email, created_at
      ) VALUES
        ('old', 'con', 1, '{"marker":"old-snapshot"}', '{"marker":"old-index"}',
         'https://old.example', '2020-01-01', 'First', 'editor', 10),
        ('live', 'con', 2, '{"marker":"live-snapshot"}', '{"marker":"live-index"}',
         'https://live.example', '2026-01-01', 'Second', 'editor', 20)`,
    );
  });
  afterEach(() => catalog.sqlite.close());

  it("returns revision metadata and only the published snapshot", async () => {
    const workspace = await getConventionWorkspace("con");
    expect(workspace?.revisions).toEqual([
      {
        id: "live",
        revision: 2,
        summary: "Second",
        actorEmail: "editor",
        createdAt: 20,
        sourceUrl: "https://live.example",
        sourceVerifiedAt: "2026-01-01",
      },
      {
        id: "old",
        revision: 1,
        summary: "First",
        actorEmail: "editor",
        createdAt: 10,
        sourceUrl: "https://old.example",
        sourceVerifiedAt: "2020-01-01",
      },
    ]);
    expect(workspace?.liveSnapshot).toBe('{"marker":"live-snapshot"}');
    const listed = JSON.stringify(workspace?.revisions);
    expect(listed).not.toContain("old-snapshot");
    expect(listed).not.toContain("live-snapshot");
    expect(listed).not.toContain("old-index");
    expect(listed).not.toContain("live-index");
  });

  it("loads the convention and its sessions without revisions", async () => {
    const loaded = await getConventionWithSessions("con");
    expect(loaded?.convention.id).toBe("con");
    expect(loaded?.sessions.map((session) => session.id)).toEqual(["event"]);
    expect(loaded).not.toHaveProperty("revisions");
    expect(loaded).not.toHaveProperty("liveSnapshot");
    const listed = JSON.stringify(loaded);
    expect(listed).not.toContain("old-snapshot");
    expect(listed).not.toContain("live-snapshot");
  });

  it("returns no live snapshot when nothing is published", async () => {
    catalog.exec(
      `UPDATE conventions
         SET status = 'draft', published_revision = NULL, published_slug = NULL
       WHERE id = 'con'`,
    );
    const workspace = await getConventionWorkspace("con");
    expect(workspace?.liveSnapshot).toBeNull();
    expect(workspace?.revisions).toHaveLength(2);
    expect(workspace?.revisions[0]).not.toHaveProperty("snapshotJson");
  });
});
