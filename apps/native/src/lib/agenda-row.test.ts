import { createInstance } from "i18next";
import { expect, it } from "vitest";
import type { ConventionEvent } from "@/db/schema";
import en from "../locales/en.json";
import { agendaRowProps } from "./agenda-row";

const event: ConventionEvent = {
  id: "dance",
  conventionId: "sample",
  title: "Midnight dance",
  startTime: "2026-09-05T04:30:00Z",
  endTime: "2026-09-05T06:15:00Z",
  room: "Hall A",
  location: "Main building",
  category: "Dance",
  ageRating: "mature",
  isAgeRestricted: true,
  contentWarning: true,
  reminderMinutes: 0,
  isInSchedule: true,
  feedStatus: null,
  description: null,
  type: null,
  sourceUid: null,
  sourceUrl: null,
  createdAt: "",
  updatedAt: "",
};

const i18n = createInstance();
await i18n.init({ lng: "en", resources: { en: { translation: en } } });
const options = {
  timeZone: "America/Chicago",
  locale: "en-US",
  colorScheme: "dark",
  t: i18n.t,
} as const;

it("keeps the local weekday, room and access notices on an overnight agenda row", () => {
  const row = agendaRowProps(event, "endedToday", { ...options, hour12: true });
  expect(row).toMatchObject({
    startClock: "11:30",
    dayPeriod: "PM",
    untilLabel: "Until Sat 1:15 AM",
    room: "Hall A",
    ageBadge: { variant: "age-mature", label: "17+ Mature" },
    contentWarningLabel: "Content warning",
    reminderLabel: "0 min before",
    statusLabel: "Earlier today",
  });
});

it("respects 24-hour clocks and cancellation without inventing a room or end time", () => {
  const row = agendaRowProps(
    { ...event, room: null, endTime: null, feedStatus: "cancelled" },
    "upcoming",
    { ...options, hour12: false },
  );
  expect(row.startClock).toBe("23:30");
  expect(row.dayPeriod).toBeUndefined();
  expect(row.untilLabel).toBeUndefined();
  expect(row.room).toBe("Main building");
  expect(row.feedStatusLabel).toBe("Cancelled");
  expect(row.statusLabel).toBeUndefined();
});
