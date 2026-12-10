import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogSchema } from "../db/schema";
import {
  addMember,
  createTestCatalog,
  type TestCatalog,
} from "../test/d1-sqlite";
import { getCatalogDb } from "./db";
import { getDashboardData, getRecentActivity } from "./queries";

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
