import { describe, expect, it } from "vitest";
import { parseIcs } from "./ical-parser";
import {
  type BrowseEvent,
  browseStateForEvent,
  conflictingSavedIds,
  conventionDayKeys,
  dayCounts,
  defaultBrowseDay,
  hourSlotStartMs,
  hourSlotsFor,
  isDropInEvent,
  matchesHourSlot,
  nextDropInDay,
  normalizeSearchQuery,
  selectBrowseEvents,
} from "./schedule-browse";

const TZ = "America/New_York";

/** `2026-09-19` is a Saturday; the con runs Friday 18th to Sunday 20th. */
function at(day: number, hour: number, minute = 0): string {
  // September 2026 is EDT (UTC-4).
  return new Date(Date.UTC(2026, 8, day, hour + 4, minute, 0)).toISOString();
}

function event(
  id: string,
  start: string,
  end: string | null,
  overrides: Partial<BrowseEvent> = {},
): BrowseEvent {
  return {
    id,
    title: id,
    startTime: start,
    endTime: end,
    room: null,
    location: null,
    category: null,
    description: null,
    isInSchedule: false,
    feedStatus: null,
    ...overrides,
  };
}

const photo = event("photo", at(19, 14), at(19, 15), {
  room: "Ballroom A",
  category: "Fursuiting",
  isInSchedule: true,
});
const draw = event("draw", at(19, 14), at(19, 15, 30), {
  room: "Cedar",
  category: "Art",
  isInSchedule: true,
  description: "Sketch along with Milo.",
});
const first = event("first", at(19, 14, 30), at(19, 15, 30), {
  room: "Maple",
  category: "Fursuiting",
});
const makers = event("makers", at(19, 11), at(19, 12), {
  room: "Ballroom A",
  category: "Community",
});
const story = event("story", at(19, 16), at(19, 17), {
  room: "Cedar",
  category: "Writing",
});
const market = event("market", at(19, 10), at(19, 18), {
  room: "Exhibit Hall",
  category: "Art",
});
const welcome = event("welcome", at(18, 14), at(18, 15), {
  room: "Ballroom A",
  category: "Community",
});
const farewell = event("farewell", at(20, 14), at(20, 15), {
  room: "Ballroom A",
  category: "Community",
});
const panels = [photo, draw, first, makers, story, market, welcome, farewell];

describe("isDropInEvent", () => {
  it("treats four hours or longer as drop-in programming", () => {
    expect(isDropInEvent(event("a", at(19, 10), at(19, 13, 59)))).toBe(false);
    expect(isDropInEvent(event("b", at(19, 10), at(19, 14)))).toBe(true);
  });

  it("never guesses from a missing end time", () => {
    expect(isDropInEvent(event("c", at(19, 10), null))).toBe(false);
  });
});

describe("conventionDayKeys", () => {
  it("lists the convention days inclusively", () => {
    expect(conventionDayKeys("2026-09-18", "2026-09-20", [], TZ)).toEqual([
      "2026-09-18",
      "2026-09-19",
      "2026-09-20",
    ]);
  });

  it("adds a day an event falls on outside the range, once", () => {
    const early = event("early", at(17, 20), at(17, 22));
    expect(
      conventionDayKeys("2026-09-18", "2026-09-20", [early, early], TZ),
    ).toEqual(["2026-09-17", "2026-09-18", "2026-09-19", "2026-09-20"]);
  });

  it("keys days in the convention zone, not UTC", () => {
    // 11 PM in New York is 3 AM UTC the next day.
    const late = event("late", at(19, 23), at(19, 23, 30));
    expect(conventionDayKeys("2026-09-19", "2026-09-19", [late], TZ)).toEqual([
      "2026-09-19",
    ]);
  });
});

describe("dayCounts and defaultBrowseDay", () => {
  it("counts only drop-ins for their filter's spoken day labels", () => {
    const overnight = event("overnight", at(18, 22), at(19, 4));
    expect([...dayCounts([welcome, overnight, market], TZ, "dropIns")]).toEqual(
      [
        ["2026-09-18", 1],
        ["2026-09-19", 1],
      ],
    );
  });

  it("opens a running overnight room on its convention start day before later options", () => {
    const late = event("overnight", at(18, 22), at(19, 4));
    const visits = [market, late];
    expect(nextDropInDay(visits, TZ, Date.parse(at(19, 1)))).toBe("2026-09-18");
    expect(nextDropInDay(visits, TZ, Date.parse(at(19, 4)))).toBe("2026-09-19");
  });

  it("ignores withdrawn, invalid, timed and finished sessions when opening drop-ins", () => {
    const now = Date.parse(at(19, 18));
    const invalid = event("invalid", "bad date", at(19, 23));
    const removed = event("removed", at(19, 17), at(19, 23), {
      feedStatus: "removed",
    });
    const cancelled = event("cancelled", at(19, 18), at(19, 23), {
      feedStatus: "cancelled",
    });
    const entries = [market, invalid, removed, cancelled, farewell];
    expect(nextDropInDay(entries, TZ, now)).toBeNull();
    const tomorrow = event("future", at(20, 10), at(20, 16));
    expect(nextDropInDay([...entries, tomorrow], TZ, now)).toBe("2026-09-20");
  });
  it("counts timed events per day and ignores drop-ins", () => {
    const counts = dayCounts(panels, TZ);
    expect(counts.get("2026-09-18")).toBe(1);
    expect(counts.get("2026-09-19")).toBe(5);
    expect(counts.get("2026-09-20")).toBe(1);
  });

  it("opens on today during the convention", () => {
    const keys = ["2026-09-18", "2026-09-19", "2026-09-20"];
    expect(defaultBrowseDay(keys, dayCounts(panels, TZ), "2026-09-19")).toBe(
      "2026-09-19",
    );
  });

  it("opens on the first day with events before the convention", () => {
    const keys = ["2026-09-18", "2026-09-19", "2026-09-20"];
    const counts = new Map([["2026-09-19", 3]]);
    expect(defaultBrowseDay(keys, counts, "2026-09-03")).toBe("2026-09-19");
    expect(defaultBrowseDay(keys, new Map(), "2026-09-03")).toBe("2026-09-18");
    expect(defaultBrowseDay([], new Map(), "2026-09-03")).toBeNull();
  });
});

describe("hour slots", () => {
  it("floors an instant to its convention-local hour", () => {
    expect(hourSlotStartMs(at(19, 14, 25), TZ)).toBe(Date.parse(at(19, 14)));
  });

  it("lists the distinct start hours of a day, in order", () => {
    expect(hourSlotsFor(panels, "2026-09-19", TZ)).toEqual([
      Date.parse(at(19, 11)),
      Date.parse(at(19, 14)),
      Date.parse(at(19, 16)),
    ]);
  });

  it("spans every day when no day is selected and skips drop-ins", () => {
    expect(hourSlotsFor(panels, null, TZ)).toEqual([
      Date.parse(at(18, 14)),
      Date.parse(at(19, 11)),
      Date.parse(at(19, 14)),
      Date.parse(at(19, 16)),
      Date.parse(at(20, 14)),
    ]);
  });

  it("matches an event to an hour if any part of it runs then", () => {
    const two = Date.parse(at(19, 14));
    const three = Date.parse(at(19, 15));
    expect(matchesHourSlot(photo, two)).toBe(true);
    expect(matchesHourSlot(photo, three)).toBe(false);
    expect(matchesHourSlot(first, two)).toBe(true);
    expect(matchesHourSlot(first, three)).toBe(true);
    expect(matchesHourSlot(makers, two)).toBe(false);
  });

  it("gives an event with no end an hour to live in", () => {
    const open = event("open", at(19, 14, 30), null);
    expect(matchesHourSlot(open, Date.parse(at(19, 15)))).toBe(true);
    expect(matchesHourSlot(open, Date.parse(at(19, 16)))).toBe(false);
  });
});

describe("selectBrowseEvents", () => {
  const all = { dayKey: null, slotStartMs: null, category: null, query: "" };

  it.each(["cancelled", "removed"] as const)(
    "shows a %s room with its status instead of offering it as a drop-in",
    (feedStatus) => {
      const withdrawn = event("closed", at(18, 12), at(18, 18), {
        feedStatus,
        isInSchedule: true,
      });
      const events = [withdrawn, market];
      const filter = { ...all, dropInsOnly: true };
      expect(selectBrowseEvents(events, filter, TZ)).toEqual({
        rows: [],
        dropIns: [market],
        total: 1,
        dayCount: 1,
      });
      expect([...dayCounts(events, TZ, "dropIns")]).toEqual([
        ["2026-09-19", 1],
      ]);
      expect(selectBrowseEvents([withdrawn], filter, TZ).total).toBe(0);

      // The full event row, unlike a drop-in, shows the feed status and
      // can be reached from a saved item or a reminder.
      expect(selectBrowseEvents(events, all, TZ).rows).toEqual([withdrawn]);
      expect(dayCounts(events, TZ).get("2026-09-18")).toBe(1);
      expect(hourSlotsFor(events, "2026-09-18", TZ)).toEqual([
        Date.parse(withdrawn.startTime),
      ]);
      const unsaved = [{ ...withdrawn, isInSchedule: false }];
      expect(selectBrowseEvents(unsaved, all, TZ).total).toBe(0);
      expect(dayCounts(unsaved, TZ).size).toBe(0);
      expect(hourSlotsFor(unsaved, null, TZ)).toEqual([]);
    },
  );

  it("keeps drop-in totals, days and results in sync when narrowing the list", () => {
    const lounge = event("lounge", at(18, 22), at(19, 3), {
      category: "Community",
    });
    const options = [...panels, lounge];
    const filter = {
      ...all,
      dropInsOnly: true,
      slotStartMs: Date.parse(at(19, 14)),
    };
    expect(selectBrowseEvents(options, filter, TZ)).toEqual({
      rows: [],
      dropIns: [lounge, market],
      dayCount: 2,
      total: 2,
    });
    expect(
      selectBrowseEvents(options, { ...filter, category: "Art" }, TZ),
    ).toEqual({
      rows: [],
      dropIns: [market],
      dayCount: 1,
      total: 2,
    });
    expect(
      selectBrowseEvents(
        options,
        { ...filter, dayKey: "2026-09-18", query: "market" },
        TZ,
      ),
    ).toEqual({
      rows: [],
      dropIns: [],
      dayCount: 0,
      total: 1,
    });
  });

  it("keeps every day when no day is selected, drop-ins aside", () => {
    const result = selectBrowseEvents(panels, all, TZ);
    expect(result.rows.map((row) => row.id)).toEqual([
      "welcome",
      "makers",
      "photo",
      "draw",
      "first",
      "story",
      "farewell",
    ]);
    expect(result.dropIns.map((row) => row.id)).toEqual(["market"]);
    expect(result.total).toBe(8);
    expect(result.dayCount).toBe(3);
  });

  it("filters to one day", () => {
    const result = selectBrowseEvents(
      panels,
      { ...all, dayKey: "2026-09-18" },
      TZ,
    );
    expect(result.rows.map((row) => row.id)).toEqual(["welcome"]);
    expect(result.dropIns).toEqual([]);
  });

  it("filters to an hour across days", () => {
    const result = selectBrowseEvents(
      panels,
      { ...all, slotStartMs: Date.parse(at(19, 14)) },
      TZ,
    );
    expect(result.rows.map((row) => row.id)).toEqual([
      "photo",
      "draw",
      "first",
    ]);
  });

  it("combines category and a trimmed, case-insensitive search", () => {
    const result = selectBrowseEvents(
      panels,
      { ...all, category: "Art", query: "  CEDAR " },
      TZ,
    );
    expect(result.rows.map((row) => row.id)).toEqual(["draw"]);
  });

  it("counts the total before category and search apply", () => {
    const result = selectBrowseEvents(
      panels,
      {
        dayKey: "2026-09-19",
        slotStartMs: Date.parse(at(19, 14)),
        category: "Art",
        query: "",
      },
      TZ,
    );
    expect(result.rows.map((row) => row.id)).toEqual(["draw"]);
    expect(result.total).toBe(4);
  });

  it("counts drop-ins in visible days and totals without applying the timed hour filter", () => {
    const result = selectBrowseEvents(
      [market],
      { ...all, slotStartMs: Date.parse(at(19, 20)) },
      TZ,
    );
    expect(result.rows).toEqual([]);
    expect(result.dropIns).toEqual([market]);
    expect(result.total).toBe(1);
    expect(result.dayCount).toBe(1);

    const searched = selectBrowseEvents(
      panels,
      { ...all, query: "exhibit" },
      TZ,
    );
    expect(searched.rows).toEqual([]);
    expect(searched.dropIns).toEqual([market]);
    expect(searched.total).toBe(8);
    expect(searched.dayCount).toBe(1);

    const filtered = selectBrowseEvents(
      [market],
      { ...all, category: "Fursuiting" },
      TZ,
    );
    expect(filtered.dropIns).toEqual([]);
    expect(filtered.total).toBe(1);
    expect(filtered.dayCount).toBe(0);
  });

  it("searches descriptions and rooms", () => {
    expect(
      selectBrowseEvents(panels, { ...all, query: "milo" }, TZ).rows.map(
        (row) => row.id,
      ),
    ).toEqual(["draw"]);
    expect(
      selectBrowseEvents(panels, { ...all, query: "exhibit" }, TZ).dropIns.map(
        (row) => row.id,
      ),
    ).toEqual(["market"]);
  });

  it("orders rows by start, then room, then title", () => {
    const result = selectBrowseEvents(
      panels,
      { ...all, dayKey: "2026-09-19" },
      TZ,
    );
    expect(result.rows.map((row) => row.id)).toEqual([
      "makers",
      "photo",
      "draw",
      "first",
      "story",
    ]);
  });

  it("drops events with an unparseable start", () => {
    const broken = event("broken", "not a date", null);
    expect(selectBrowseEvents([broken, photo], all, TZ).rows).toHaveLength(1);
  });

  it("files an imported all-weekend event under drop-ins, not a 12 AM chip", () => {
    const [parsed] = parseIcs(`BEGIN:VCALENDAR
VERSION:2.0
X-WR-TIMEZONE:${TZ}
BEGIN:VEVENT
DTSTART;VALUE=DATE:20260904
DTEND;VALUE=DATE:20260907
SUMMARY:Dealers Den (all weekend)
UID:dealers-den
END:VEVENT
END:VCALENDAR`).events;
    const den = event(
      "den",
      parsed.startTime.toISOString(),
      parsed.endTime?.toISOString() ?? null,
    );

    const result = selectBrowseEvents(
      [den],
      { ...all, dayKey: "2026-09-04" },
      TZ,
    );

    expect(result.rows).toEqual([]);
    expect(result.dropIns).toEqual([den]);
    expect(hourSlotsFor([den], "2026-09-04", TZ)).toEqual([]);
  });
});

describe("conflictingSavedIds", () => {
  it("flags only saved, live, timed events that overlap", () => {
    const conflicts = conflictingSavedIds([
      photo,
      draw,
      first,
      { ...market, isInSchedule: true },
      { ...story, isInSchedule: true },
      { ...farewell, isInSchedule: true, feedStatus: "cancelled" },
      { ...welcome, isInSchedule: true },
    ]);
    expect([...conflicts].sort()).toEqual(["draw", "photo"]);
  });
});

describe("helpers", () => {
  it("normalises a query", () => {
    expect(normalizeSearchQuery("  Cedar ")).toBe("cedar");
  });

  it("describes the browse state that shows an event", () => {
    expect(browseStateForEvent(photo, TZ)).toEqual({
      dayKey: "2026-09-19",
      slotStartMs: null,
      category: null,
      query: "",
    });
  });

  it("reveals a notification target hidden by the previous filters and search", () => {
    const previous = {
      dayKey: "2026-09-18",
      slotStartMs: hourSlotStartMs(at(18, 10), TZ),
      category: "Writing",
      query: "unrelated",
    };
    expect(selectBrowseEvents(panels, previous, TZ).rows).toEqual([]);

    const reset = { ...previous, ...browseStateForEvent(photo, TZ) };
    expect(selectBrowseEvents(panels, reset, TZ).rows).toContain(photo);
  });
});
