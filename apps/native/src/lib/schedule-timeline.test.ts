import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";
import en from "../locales/en.json";
import { agendaGapLabel } from "./agenda-labels";
import { groupPersonalScheduleByDay } from "./personal-schedule";
import {
  buildScheduleTimeline,
  scheduleOverview,
  scheduleTimeRange,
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
    expect(scheduleOverview(days)).toEqual({
      featuredId: tokyo.id,
      singleConvention: undefined,
    });
  });
});

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });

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
