import { drizzle } from "drizzle-orm/d1";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogSchema } from "../../../../db/schema";
import { getCatalogDatabase, getCatalogDb } from "../../../../lib/db";
import {
  createTestCatalog,
  type TestCatalog,
} from "../../../../test/d1-sqlite";
import { form, redirectOf } from "../../../../test/next-request";
import { createScheduleEvent, updateScheduleEvent } from "../../actions";
import ConventionWorkspacePage from "./page";

// The real gate runs on D1 in org-isolation.test.ts; here it only passes
// the requested id through, as it does for platform staff.
vi.mock("../../../../lib/auth", () => ({
  requireConventionAccess: vi.fn(async (conventionId: string) => ({
    email: "editor",
    role: "editor",
    conventionId,
    orgId: null,
    via: "platform",
    orgRole: null,
  })),
}));
vi.mock("../../../../lib/db", () => ({
  getCatalogDatabase: vi.fn(),
  getCatalogDb: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async () => ({
  redirect: (await import("../../../../test/next-request")).redirectMock,
}));

describe("schedule validation feedback", () => {
  let catalog: TestCatalog;
  beforeEach(() => {
    catalog = createTestCatalog();
    vi.mocked(getCatalogDatabase).mockResolvedValue(catalog.database);
    vi.mocked(getCatalogDb).mockResolvedValue(
      drizzle(catalog.database, { schema: catalogSchema }),
    );
    catalog.exec(`INSERT INTO conventions
      (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, created_by, updated_by, created_at, updated_at)
      VALUES ('con', 'demo', 'Demo', 'York', 'UK', '2026-11-01', '2026-11-02', 'UTC', 'https://example.org', 'editor', 'editor', 0, 0)`);
    for (let index = 0; index < 12; index++) {
      const hour = String(index).padStart(2, "0");
      catalog.exec(
        `INSERT INTO schedule_events (id, convention_id, title, starts_at, ends_at, updated_by, updated_at)
        VALUES (?, 'con', ?, ?, ?, 'editor', 0)`,
        String(index),
        `Talk ${index}`,
        `2026-11-01T${hour}:00`,
        `2026-11-01T${hour}:30`,
      );
    }
  });
  afterEach(() => catalog.sqlite.close());

  const values = {
    conventionId: "con",
    title: "Talk 11",
    startsAt: "2026-11-01T11:00",
    endsAt: "2026-11-01T10:00",
  };
  async function render(searchParams: Record<string, string>) {
    return renderToStaticMarkup(
      await ConventionWorkspacePage({
        params: Promise.resolve({ id: "con" }),
        searchParams: Promise.resolve(searchParams),
      }),
    );
  }

  const overnight = {
    conventionId: "con",
    updatedAt: "0",
    title: "Lantern workshop",
    startsAtDate: "2026-11-01",
    startsAtTime: "23:30",
    endsAtDate: "2026-11-02",
    endsAtTime: "00:15",
  };

  it("keeps both local dates, minutes and edit values for an overnight session", async () => {
    const pasted = {
      ...overnight,
      title: "Lantern\r\nworkshop",
      room: "Willow\nHall",
    };
    expect(await redirectOf(() => createScheduleEvent(form(pasted)))).toBe(
      "/conventions/con?saved=session",
    );
    const html = await render({ sessionSearch: "Lantern" });
    expect(html).toContain("Lantern workshop");
    expect(html).toContain("Willow Hall");
    expect(html).toContain("Nov 1, 2026 23:30 – Nov 2, 2026 00:15");
    const edit = html.split('id="add-session"')[0];
    for (const [name, value] of Object.entries(overnight)) {
      if (name.endsWith("Date") || name.endsWith("Time")) {
        expect(edit).toMatch(new RegExp(`name="${name}"[^>]*value="${value}"`));
      }
    }
  });

  it("saves a same-day edit with one date in the summary", async () => {
    const edit = {
      ...overnight,
      eventId: "11",
      eventUpdatedAt: "0",
      conventionUpdatedAt: "0",
      endsAtDate: "2026-11-01",
      endsAtTime: "23:55",
    };
    expect(await redirectOf(() => updateScheduleEvent(form(edit)))).toBe(
      "/conventions/con?saved=session",
    );
    expect(await render({ sessionSearch: "Lantern" })).toContain(
      "Nov 1, 2026 23:30 – 23:55",
    );
  });

  it("never replaces a partial edit with a stale combined timestamp", async () => {
    const incomplete = {
      ...overnight,
      endsAtTime: "",
      endsAt: "2026-11-02T00:15",
    };
    expect(await redirectOf(() => createScheduleEvent(form(incomplete)))).toBe(
      "/conventions/con?error=invalid-event&field=endsAt#add-session",
    );
  });

  it("marks the end date when an edit ends on the previous calendar day", async () => {
    const edit = {
      ...overnight,
      eventId: "11",
      eventUpdatedAt: "0",
      conventionUpdatedAt: "0",
      startsAtDate: "2026-11-02",
      startsAtTime: "09:00",
      endsAtDate: "2026-11-01",
      endsAtTime: "10:00",
    };
    const url = await redirectOf(() => updateScheduleEvent(form(edit)));
    const html = await render(
      Object.fromEntries(new URL(url, "https://example.test").searchParams),
    );
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
    const target = html.split('id="session-11"')[1]?.split("</details>")[0];
    expect(target).toMatch(
      /<input (?=[^>]*name="endsAtDate")[^>]*aria-invalid="true"/,
    );
    expect(target).toContain("Choose the start date or a later date.");
  });

  it("identifies an incomplete start date separately from its clock time", async () => {
    const url = await redirectOf(() =>
      createScheduleEvent(form({ ...overnight, startsAtDate: "" })),
    );
    const html = await render(
      Object.fromEntries(new URL(url, "https://example.test").searchParams),
    );
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
    const target = html.split('id="add-session"')[1]?.split("</form>")[0];
    expect(target).toMatch(
      /<input (?=[^>]*name="startsAtDate")[^>]*aria-invalid="true"/,
    );
    expect(target).toContain("Enter a valid start date.");
  });

  it("marks a revision live only while the convention is published", async () => {
    catalog.exec(
      `INSERT INTO convention_revisions (
        id, convention_id, revision, snapshot_json, summary, actor_email, created_at
      ) VALUES ('rev', 'con', 1, '{}', 'First', 'editor', 0)`,
    );
    catalog.exec(
      "UPDATE conventions SET published_revision = 1, status = 'draft' WHERE id = 'con'",
    );
    const draft = await render({ published: "1" });
    expect(draft).not.toContain("LIVE");
    expect(draft).not.toContain("Live v1");
    expect(draft).not.toContain("is the current published revision");
    expect(draft).toContain("Previous revision");
    catalog.exec(
      "UPDATE conventions SET status = 'published' WHERE id = 'con'",
    );
    const saved = await render({ saved: "session" });
    expect(saved).toContain("LIVE");
    expect(saved).toContain("Live v1");
    expect(saved).toContain("Unpublished edits");
    expect(saved).toContain("Attendees still see v1.");
    expect(await render({ published: "1" })).toContain(
      "is the current published revision",
    );
  });

  it("reopens the edited session on its page, including edits started from search results", async () => {
    const filtered = await render({ sessionSearch: "Talk 11" });
    expect(filtered).toContain('id="session-11"');
    expect(filtered).not.toContain('id="session-10"');
    const url = await redirectOf(() =>
      updateScheduleEvent(form({ ...values, eventId: "11" })),
    );
    expect(url).toBe(
      "/conventions/con?error=invalid-event&field=endsAt&session=11#session-11",
    );
    const html = await render(
      Object.fromEntries(new URL(url, "https://example.test").searchParams),
    );
    expect(html).toMatch(/<details id="session-11"[^>]* open=""/);
    expect(html).toContain("Showing 11–12 of 12 matching sessions");
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
    const target = html.split('id="session-11"')[1]?.split("</details>")[0];
    expect(target).toContain(
      "Enter a valid local end time after the start time.",
    );
  });

  it("marks only the new-session form when adding a session outside convention dates", async () => {
    const url = await redirectOf(() =>
      createScheduleEvent(form({ ...values, endsAt: "2026-11-03T01:00" })),
    );
    expect(url).toBe(
      "/conventions/con?error=event-date&field=endsAt#add-session",
    );
    const html = await render(
      Object.fromEntries(new URL(url, "https://example.test").searchParams),
    );
    expect(html.match(/aria-invalid="true"/g)).toHaveLength(1);
    const formHtml = html.split('id="add-session"')[1]?.split("</form>")[0];
    expect(formHtml).toContain("Choose a date within the convention dates.");
  });

  it("returns to the catalog when the edited session no longer belongs to the convention", async () => {
    expect(
      await redirectOf(() =>
        updateScheduleEvent(form({ ...values, eventId: "gone" })),
      ),
    ).toBe("/conventions?error=missing");
  });
});
