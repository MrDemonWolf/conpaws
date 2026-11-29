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
    const activity = await getRecentActivity("editor");
    const { recent } = await getDashboardData("editor");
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
    const activity = await getRecentActivity("owner");
    const { recent } = await getDashboardData("owner");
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
