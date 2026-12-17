import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import { agendaGapLabel } from "./agenda-labels";
import { groupPersonalScheduleByDay } from "./personal-schedule";
import {
  buildScheduleTimeline,
  dropInConventionId,
  scheduleDays,
  scheduleDetails,
  scheduleOverview,
  scheduleTimeRange,
  splitScheduleTimeline,
} from "./schedule-timeline";

const next = {
  id: "meetup",
  conventionId: "preview",
  conventionName: "Preview",
  timeZone: "America/Chicago",
  startTime: "2026-09-04T23:30:00Z",
  endTime: "2026-09-05T00:30:00Z",
  event: { feedStatus: null, title: "Meetup" },
};
const later = {
  ...next,
  id: "dance",
  event: { feedStatus: null, title: "Late Dance" },
  startTime: "2026-09-05T04:30:00Z",
  endTime: "2026-09-05T06:15:00Z",
};

describe("Schedule breaks across midnight", () => {
  const first = {
    ...next,
    startTime: "2026-09-05T05:10:00Z",
    endTime: "2026-09-05T05:20:00Z",
  };
  const second = {
    ...next,
    id: "art",
    startTime: "2026-09-05T06:30:00Z",
    endTime: "2026-09-05T07:00:00Z",
  };

  it.each([
    ["live", later, 15],
    ["other convention", { ...later, conventionId: "other" }, 70],
    [
      "cancelled",
      { ...later, event: { ...later.event, feedStatus: "cancelled" } },
      70,
    ],
    [
      "removed",
      { ...later, event: { ...later.event, feedStatus: "removed" } },
      70,
    ],
    ["all day", { ...later, startTime: "2026-09-04T05:00:00Z" }, 70],
    ["unpublished end", { ...later, endTime: null }, 70],
  ] as const)("measures the break after midnight (%s)", (_, panel, minutes) => {
    const now = new Date("2026-09-05T05:05:00Z");
    const days = groupPersonalScheduleByDay([panel, first, second], now);
    expect(buildScheduleTimeline(days, now)[1]?.data).toMatchObject([
      { id: "meetup" },
      { id: "gap:meetup:art", gap: { kind: "free", minutes } },
      { id: "art" },
    ]);
  });

  it("retains the overnight commitment when the live panel moves beside the timeline", () => {
    const now = new Date("2026-09-05T05:05:00Z");
    const days = groupPersonalScheduleByDay([later, first, second], now);
    const panes = splitScheduleTimeline(
      buildScheduleTimeline(days, now),
      later.id,
    );
    expect(panes?.focus).toMatchObject({
      day: "2026-09-04",
      row: { id: "dance", status: "now" },
    });
    expect(panes?.sections).toMatchObject([
      {
        key: "2026-09-05",
        data: [
          { id: "meetup" },
          { id: "gap:meetup:art", gap: { kind: "free", minutes: 15 } },
          { id: "art" },
        ],
      },
    ]);
  });

  it("names only the overnight event from the same convention", () => {
    const now = new Date("2026-09-05T05:05:00Z");
    const other = {
      ...later,
      id: "private",
      conventionId: "other",
      endTime: "2026-09-05T07:00:00Z",
      event: { feedStatus: null, title: "Other convention meeting" },
    };
    const art = { ...second, startTime: "2026-09-05T06:00:00Z" };
    const days = groupPersonalScheduleByDay([later, other, first, art], now);
    const row = buildScheduleTimeline(days, now)[1]?.data[1];
    expect(row?.kind === "gap" && agendaGapLabel(row.gap, i18n.t)).toBe(
      "15 min overlap · Late Dance",
    );
  });
});

describe("Schedule on a wide display", () => {
  const now = new Date(next.startTime);
  const timeline = (events: (typeof next)[]) =>
    buildScheduleTimeline(groupPersonalScheduleByDay(events, now), now);

  it.each([
    ["2026-09-05T00:45:00Z", "free"],
    ["2026-09-05T00:30:00Z", "backToBack"],
    ["2026-09-05T00:15:00Z", "overlap"],
  ])(
    "keeps the gap for a panel at %s with its preceding panel (%s)",
    (startTime, kind) => {
      const original = timeline([
        next,
        { ...later, startTime, endTime: "2026-09-05T01:30:00Z" },
      ]);
      const panes = splitScheduleTimeline(original, next.id);
      expect(panes?.focus.gap?.kind).toBe(kind);
      expect(panes?.focus.freeTime).toEqual(
        kind === "free"
          ? {
              startTime: next.endTime,
              endTime: startTime,
              timeZone: next.timeZone,
            }
          : undefined,
      );
      expect(panes?.sections[0].data.map((row) => row.id)).toEqual(["dance"]);
      expect(original[0].data).toHaveLength(3);
    },
  );

  it("does not create a transition for a drop-in without a visit time", () => {
    const allEvening = { ...later, startTime: next.endTime };
    const panes = splitScheduleTimeline(timeline([next, allEvening]), next.id);
    expect(panes?.focus.gap).toBeUndefined();
    expect(panes?.sections[0].data).toMatchObject([{ id: allEvening.id }]);
  });

  it("does not strand a side column or split missing and withdrawn selections", () => {
    expect(splitScheduleTimeline([], undefined)).toBeNull();
    expect(splitScheduleTimeline(timeline([next]), next.id)).toBeNull();
    expect(
      splitScheduleTimeline(timeline([next, later]), "missing"),
    ).toBeNull();
    const withdrawn = {
      ...next,
      event: { ...next.event, feedStatus: "cancelled" as const },
    };
    const sections = buildScheduleTimeline(
      groupPersonalScheduleByDay([withdrawn, later], now),
      now,
    );
    expect(splitScheduleTimeline(sections, undefined)).toBeNull();
    expect(
      splitScheduleTimeline(sections, later.id)?.sections[0].data,
    ).toMatchObject([{ id: next.id }]);
  });

  it("does not invent a break between conventions or for an unknown end", () => {
    const other = { ...later, conventionId: "other" };
    expect(
      splitScheduleTimeline(timeline([next, other]), next.id)?.focus.gap,
    ).toBeUndefined();
    const days = groupPersonalScheduleByDay(
      [{ ...next, endTime: null }, later],
      now,
    );
    expect(
      splitScheduleTimeline(buildScheduleTimeline(days, now), next.id)?.focus
        .gap,
    ).toBeUndefined();
  });
});

describe("Schedule highlight", () => {
  it("keeps a live event until its end and then promotes the next event", () => {
    const overviewAt = (time: string) =>
      scheduleOverview(
        groupPersonalScheduleByDay([later, next], new Date(time)),
      );
    expect(overviewAt(next.startTime).featuredId).toBe(next.id);
    expect(overviewAt(next.endTime)).toEqual({
      featuredId: later.id,
      singleConvention: later,
    });
    expect(overviewAt(later.endTime).featuredId).toBeUndefined();
  });

  it.each(["cancelled", "removed"] as const)(
    "keeps %s entries visible without promoting them",
    (feedStatus) => {
      const withdrawn = { ...next, event: { ...next.event, feedStatus } };
      const now = new Date(next.startTime);
      const days = groupPersonalScheduleByDay([withdrawn, later], now);
      expect(scheduleOverview(days).featuredId).toBe(later.id);
      expect(days[0].data[0]).toBe(withdrawn);
      expect(
        scheduleOverview(groupPersonalScheduleByDay([withdrawn], now))
          .featuredId,
      ).toBeUndefined();
    },
  );

  it("chooses the earlier instant when local dates disagree across conventions", () => {
    const tokyo = { ...next, conventionId: "east", timeZone: "Asia/Tokyo" };
    const la = {
      ...later,
      conventionId: "west",
      timeZone: "America/Los_Angeles",
    };
    const days = groupPersonalScheduleByDay(
      [la, tokyo],
      new Date(next.startTime),
    );
    expect(days[0].data[0]).toBe(la);
    const panes = splitScheduleTimeline(
      buildScheduleTimeline(days, new Date(next.startTime)),
      tokyo.id,
    );
    expect(panes?.focus.day).toBe(days[1].key);
    expect(panes?.sections).toMatchObject([{ data: [{ id: la.id }] }]);
    expect(scheduleOverview(days)).toEqual({
      featuredId: tokyo.id,
      singleConvention: undefined,
    });
  });
});

describe("day shortcuts on a wide schedule", () => {
  const now = new Date(next.startTime);
  const tomorrow = {
    ...later,
    id: "tomorrow",
    startTime: "2026-09-05T15:00:00Z",
    endTime: "2026-09-05T16:00:00Z",
  };

  it("counts the featured event once and jumps only to another visible row", () => {
    const days = groupPersonalScheduleByDay([later, tomorrow, next], now);
    expect(scheduleDays(days, next.id)).toEqual([
      { key: "2026-09-04", count: 2, targetId: later.id, last: later },
      { key: "2026-09-05", count: 1, targetId: tomorrow.id, last: tomorrow },
    ]);
    expect(scheduleDays(days, later.id)[0].targetId).toBe(next.id);
    expect(scheduleDays(days, tomorrow.id)[1].targetId).toBeUndefined();
  });

  it("takes the latest finish even when a shorter panel starts later", () => {
    const short = {
      ...later,
      startTime: "2026-09-04T23:40:00Z",
      endTime: "2026-09-04T23:50:00Z",
    };
    expect(
      scheduleDays(groupPersonalScheduleByDay([next, short], now), next.id)[0]
        .last,
    ).toBe(next);
  });

  it.each([
    { endTime: null },
    { endTime: "2026-09-05T10:30:00Z" },
    { timeZone: "America/Denver" },
  ])("does not claim an exact finish for an ambiguous day (%o)", (change) => {
    const days = groupPersonalScheduleByDay(
      [next, { ...later, ...change }],
      now,
    );
    expect(scheduleDays(days, next.id)[0]).toEqual({
      key: "2026-09-04",
      count: 2,
      targetId: later.id,
      last: undefined,
    });
  });

  it("omits withdrawn rows and can skip an entire cancelled day", () => {
    const days = groupPersonalScheduleByDay(
      [
        next,
        { ...later, event: { ...later.event, feedStatus: "removed" as const } },
        {
          ...tomorrow,
          event: { ...tomorrow.event, feedStatus: "cancelled" as const },
        },
      ],
      now,
    );
    expect(scheduleDays(days, next.id)).toEqual([
      { key: "2026-09-04", count: 1, targetId: undefined, last: next },
    ]);
  });
});

describe("Find a drop-in", () => {
  const other = { ...next, id: "other", conventionId: "other-convention" };

  it("ignores an older convention that has disappeared from the timeline", () => {
    const entries = [other, later];
    const days = groupPersonalScheduleByDay(entries, new Date(later.startTime));
    expect(
      dropInConventionId(entries, scheduleOverview(days).singleConvention),
    ).toBe(later.conventionId);
  });

  it("uses the featured convention, leaving an unscoped mixed list to Home", () => {
    expect(dropInConventionId([next, other], other)).toBe(other.conventionId);
    expect(dropInConventionId([next, other], undefined)).toBeUndefined();
  });

  it("retains the single-convention shortcut after the final event", () => {
    expect(dropInConventionId([next, later], undefined)).toBe(
      next.conventionId,
    );
    expect(dropInConventionId([], undefined)).toBeUndefined();
  });
});

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });

describe("Schedule details beside the timeline", () => {
  const event = {
    ...next.event,
    startTime: next.startTime,
    endTime: next.endTime,
    category: "Music",
    room: "A",
    description: "  Group singalong  ",
    isAgeRestricted: false,
    ageRating: null,
    contentWarning: false,
  };
  it("uses the published duration and avoids repeated labels", () => {
    const details = scheduleDetails(event, i18n.t);
    expect(details.description).toBe("Group singalong");
    expect(details.meta).toBe("Music · 1 h");
    expect(
      scheduleDetails({ ...event, category: event.room, endTime: null }, i18n.t)
        .meta,
    ).toBe("");
    expect(
      scheduleDetails({ ...event, endTime: later.endTime }, i18n.t).meta,
    ).toBe("Music");
  });

  it("keeps the next break reachable even with a long imported description", () => {
    const preview = (description: string) =>
      scheduleDetails({ ...event, description }, i18n.t).description;
    expect(preview("  Bring  pencils.\n\nMeet in Studio A.  ")).toBe(
      "Bring pencils. Meet in Studio A.",
    );
    expect(preview(event.title)).toBeUndefined();
    expect(preview("  ")).toBeUndefined();
    const start = `${"a".repeat(99)}🐾`;
    expect(preview(start)).toBe(start);
    expect(preview(start.padEnd(50_000, "z"))).toBe(`${start}…`);
  });

  it.each([
    { contentWarning: true },
    { ageRating: "mature" as const },
    { ageRating: "adult" as const },
    { isAgeRestricted: true },
  ])("keeps flagged descriptions inside details (%o)", (restriction) => {
    expect(
      scheduleDetails({ ...event, ...restriction }, i18n.t).description,
    ).toBeUndefined();
  });
});

describe("Schedule featured time", () => {
  it("respects the clock preference and the convention zone", () => {
    expect(scheduleTimeRange(next, "en-US", true, i18n.t)).toMatch(
      /6:30\s*–\s*7:30\s*PM/,
    );
    expect(scheduleTimeRange(next, "en-US", false, i18n.t)).toMatch(
      /18:30\s*–\s*19:30/,
    );
  });

  it("distinguishes both occurrences of the repeated hour when daylight saving ends", () => {
    const repeated = {
      ...next,
      startTime: "2026-11-01T06:30:00Z",
      endTime: "2026-11-01T07:30:00Z",
    };
    expect(scheduleTimeRange(repeated, "en-US", true, i18n.t)).toBe(
      "1:30 AM GMT-5 to 1:30 AM GMT-6",
    );
    expect(scheduleTimeRange(repeated, "en-US", false, i18n.t)).toBe(
      "01:30 GMT-5 to 01:30 GMT-6",
    );
  });

  it("shows the next weekday for overnight events, and no made-up end for unknown durations", () => {
    expect(scheduleTimeRange(later, "en-US", true, i18n.t)).toBe(
      "11:30 PM to Sat 1:15 AM",
    );
    expect(
      scheduleTimeRange({ ...later, endTime: null }, "en-US", false, i18n.t),
    ).toBe("23:30");
  });
});
