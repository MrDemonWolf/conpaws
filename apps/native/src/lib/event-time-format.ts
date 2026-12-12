/**
 * Shared date and time formatting for the schedule surfaces.
 *
 * Both schedule lists used to build an `Intl.DateTimeFormat` per row and per
 * section header. This app installs the formatjs `DateTimeFormat` polyfill,
 * where constructing a formatter costs roughly ninety times what reusing one
 * costs, so a search keystroke that re-renders a windowed list paid for two
 * constructions per visible row.
 *
 * The cache key carries everything that can change the output, so a hit is
 * always safe to reuse. The supported locales, the convention time zones on
 * one device and the clock preference are all small finite sets, so the map
 * never grows unbounded.
 */

import type { TFunction } from "i18next";
import { conventionDayKey, dayKeyDifference } from "./convention-time";

export function formatEventDuration(minutes: number, t: TFunction): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return t(
      minutes === 1
        ? "convention.panel.durationMinutesOne"
        : "convention.panel.durationMinutesMany",
      { count: minutes },
    );
  }
  return rest === 0
    ? t("convention.panel.durationHours", { hours })
    : t("convention.panel.durationHoursMinutes", { hours, minutes: rest });
}

/**
 * The Now card's countdown line: "12 min until it starts" or "12 min left",
 * and from an hour out "7 h 33 min until it starts". Minutes alone read as
 * "453 min" for a panel later in the day.
 */
export function formatMinutesUntilStart(minutes: number, t: TFunction): string {
  if (minutes >= 60)
    return t("convention.now.durationUntil", {
      duration: formatEventDuration(minutes, t),
    });
  return t(
    minutes === 1
      ? "convention.now.minutesUntilOne"
      : "convention.now.minutesUntilMany",
    { count: minutes },
  );
}

export function formatMinutesLeft(minutes: number, t: TFunction): string {
  if (minutes >= 60)
    return t("convention.now.durationLeft", {
      duration: formatEventDuration(minutes, t),
    });
  return t(
    minutes === 1
      ? "convention.now.minutesLeftOne"
      : "convention.now.minutesLeftMany",
    { count: minutes },
  );
}

type FormatterKind =
  | "time"
  | "timeWithOffset"
  | "shortTime"
  | "dayLabel"
  | "shortDayLabel"
  | "date"
  | "dateAndTime"
  | "weekdayShort"
  | "hourOnly"
  | "dayOfMonth"
  | "monthYear";

const FORMATTER_OPTIONS: Record<FormatterKind, Intl.DateTimeFormatOptions> = {
  time: { hour: "numeric", minute: "2-digit" },
  timeWithOffset: {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "shortOffset",
  },
  shortTime: { timeStyle: "short" },
  dayLabel: { weekday: "long", month: "long", day: "numeric" },
  shortDayLabel: { weekday: "short", month: "short", day: "numeric" },
  date: { dateStyle: "medium" },
  dateAndTime: { dateStyle: "full", timeStyle: "short" },
  weekdayShort: { weekday: "short" },
  hourOnly: { hour: "numeric" },
  dayOfMonth: { day: "numeric" },
  monthYear: { month: "long", year: "numeric" },
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

/**
 * A shared formatter for one kind of output. `timeZone` left undefined means
 * the device zone, which is what a plain calendar date wants.
 */
export function scheduleFormatter(
  kind: FormatterKind,
  locale: string,
  timeZone?: string,
  hour12?: boolean,
): Intl.DateTimeFormat {
  const key = `${kind}|${locale}|${timeZone ?? ""}|${hour12 ?? ""}`;
  const cached = formatterCache.get(key);
  if (cached) return cached;

  // `hour12` is asked for as a boolean but applied as an hour cycle, because
  // `hour12: true` resolves to whichever 12-hour cycle the locale prefers, and
  // for German and Japanese that is h11, which counts 0 to 11. A device set to
  // 12-hour time then rendered half past midday as "0:30 PM". Naming h12 and
  // h23 outright keeps the user's choice and skips the two cycles nobody wants.
  const hourCycle =
    hour12 === undefined
      ? undefined
      : hour12
        ? ("h12" as const)
        : ("h23" as const);

  // A 24-hour clock pads the hour and a 12-hour one does not: "00:30" and
  // "7:00 PM" are both what their readers expect, and "0:30" and "07:00 PM"
  // are both slightly wrong.
  const hourWidth =
    hourCycle === "h23" ? ({ hour: "2-digit" } as const) : undefined;

  const formatter = new Intl.DateTimeFormat(locale, {
    ...FORMATTER_OPTIONS[kind],
    ...(timeZone === undefined ? {} : { timeZone }),
    ...(hourCycle === undefined ? {} : { hourCycle }),
    ...((kind === "time" || kind === "timeWithOffset") && hourWidth
      ? hourWidth
      : {}),
  });
  formatterCache.set(key, formatter);
  return formatter;
}

/** The clock time of an event, in the convention's zone. */
export function formatEventTime(
  isoString: string | null,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  if (!isoString) return "";
  const value = new Date(isoString);
  if (Number.isNaN(value.getTime())) return "";
  return scheduleFormatter("time", locale, timeZone, hour12).format(value);
}

/**
 * How many convention-local days later than the start the end falls, counting
 * calendar days rather than elapsed hours: an event running 10 PM to 1 AM
 * spans one day, and so does one running 1 AM to 11 PM.
 *
 * Zero when either instant is missing or unparseable, so callers fall back to
 * the plain clock time rather than inventing a day boundary.
 */
export function eventEndDayOffset(
  startIso: string,
  endIso: string | null,
  timeZone: string,
): number {
  if (!endIso) return 0;
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;

  const startKey = conventionDayKey(start, timeZone);
  const endKey = conventionDayKey(end, timeZone);
  if (startKey === endKey) return 0;

  const days = dayKeyDifference(startKey, endKey);
  return Number.isFinite(days) ? days : 0;
}

/**
 * The end of an event, for the two-line time column on a schedule row.
 *
 * A bare clock time is a lie for anything that crosses midnight: IndyFurCon's
 * three-day "Tabletop Gaming" rendered as "10:00 PM" over "9:00 PM", which
 * reads as ending before it starts. When the end lands on a different
 * convention-local day it carries an abbreviated weekday — "Sun 9:00 PM".
 * The weekday comes from `Intl`, so it needs no new translated strings.
 */
export function formatEventEndTime(
  startIso: string,
  endIso: string | null,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  const clock = formatEventTime(endIso, timeZone, locale, hour12);
  if (!clock || !endIso) return clock;
  if (eventEndDayOffset(startIso, endIso, timeZone) === 0) return clock;

  const weekday = scheduleFormatter("weekdayShort", locale, timeZone).format(
    new Date(endIso),
  );
  return `${weekday} ${clock}`;
}

/**
 * The end of an event for the action sheet, which prints the start as a full
 * date and time and has the width to match. A same-day end stays a clock time
 * so the common row does not repeat the date it just said.
 */
export function formatEventEndDateTime(
  startIso: string,
  endIso: string | null,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  if (!endIso) return "";
  const end = new Date(endIso);
  if (Number.isNaN(end.getTime())) return "";
  if (eventEndDayOffset(startIso, endIso, timeZone) === 0) {
    return formatEventTime(endIso, timeZone, locale, hour12);
  }
  return scheduleFormatter("dateAndTime", locale, timeZone, hour12).format(end);
}

/** The day heading for a group of events, in the convention's zone. */
export function formatEventDayLabel(
  isoString: string,
  timeZone: string,
  locale: string,
): string {
  return scheduleFormatter("dayLabel", locale, timeZone).format(
    new Date(isoString),
  );
}

export interface NowHeroTimes {
  /** "10:00 AM to 11:00 AM" */
  timeLine: string;
  callout: { label: string; value: string; sub?: string };
}

/**
 * The time line and callout on the Now card. A running hero counts down to
 * its end; an upcoming one counts down to its start.
 *
 * An upcoming hero on a later convention day (a pre-con pick, or tomorrow's
 * first pick when nothing was saved for today) names its day instead: a bare
 * "Starts at 10:00 AM" read as a panel that began hours ago, beside a
 * countdown like "72 h 30 min until it starts".
 */
export function formatNowHeroTimes({
  kind,
  onAnotherDay,
  startTime,
  endTime,
  nowMs,
  timeZone,
  locale,
  hour12,
  t,
}: {
  kind: "current" | "next";
  onAnotherDay: boolean;
  startTime: string;
  endTime: string | null;
  nowMs: number;
  timeZone: string;
  locale: string;
  hour12?: boolean;
  t: TFunction;
}): NowHeroTimes {
  const start = formatEventTime(startTime, timeZone, locale, hour12);
  const end = endTime
    ? formatEventEndTime(startTime, endTime, timeZone, locale, hour12)
    : "";
  const range = endTime
    ? t("convention.eventTimeRange", { start, end })
    : start;
  const laterDay =
    kind === "next" && onAnotherDay
      ? formatEventDayLabel(startTime, timeZone, locale)
      : null;
  const timeLine = laterDay ? `${laterDay} · ${range}` : range;
  const minutesTo = (iso: string) =>
    Math.max(0, Math.round((Date.parse(iso) - nowMs) / 60_000));

  if (kind === "current") {
    return {
      timeLine,
      callout: endTime
        ? {
            label: t("convention.now.until"),
            value: end,
            sub: formatMinutesLeft(minutesTo(endTime), t),
          }
        : {
            label: t("convention.now.until"),
            value: t("convention.now.unknownEnd"),
          },
    };
  }
  return {
    timeLine,
    callout: {
      label: t("convention.now.startsAt"),
      value: start,
      sub: laterDay ?? formatMinutesUntilStart(minutesTo(startTime), t),
    },
  };
}

/**
 * The day heading for a plain calendar date.
 *
 * Formatted in UTC: handing "2026-07-04" to a formatter in the device's zone
 * renders it as the 3rd anywhere west of Greenwich.
 */
export function formatDayKeyLabel(
  dayKey: string,
  locale: string,
  length: "long" | "short" = "long",
): string {
  return scheduleFormatter(
    length === "short" ? "shortDayLabel" : "dayLabel",
    locale,
    "UTC",
  ).format(new Date(`${dayKey}T00:00:00Z`));
}

/**
 * A convention day as a medium date. Midday, so the device zone cannot move
 * the rendered date onto the day before or after.
 */
export function formatConventionDate(dayKey: string, locale: string): string {
  return scheduleFormatter("date", locale).format(
    new Date(`${dayKey}T12:00:00`),
  );
}

/**
 * A `Date` as a medium date, through the shared cache.
 *
 * Four screens built their own `Intl.DateTimeFormat` for this instead, one of
 * them inside render -- the per-construction cost this module's cache exists
 * to avoid. `timeZone` defaults to the device zone, which is what a picker
 * value and a convention start date both want.
 */
export function formatMediumDate(
  value: Date,
  locale: string,
  timeZone?: string,
): string {
  return scheduleFormatter("date", locale, timeZone).format(value);
}

/** A `Date` as a short wall-clock time, through the shared cache. */
export function formatShortTime(
  value: Date,
  locale: string,
  timeZone?: string,
  hour12?: boolean,
): string {
  return scheduleFormatter("shortTime", locale, timeZone, hour12).format(value);
}

/** "2 PM" / "14": the label of an hour chip, in the convention's zone. */
export function formatHourLabel(
  ms: number,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  return scheduleFormatter("hourOnly", locale, timeZone, hour12).format(
    new Date(ms),
  );
}

/** "Sat": the weekday of a plain calendar date, for the day strip. */
export function formatDayKeyWeekday(dayKey: string, locale: string): string {
  return scheduleFormatter("weekdayShort", locale, "UTC").format(
    new Date(`${dayKey}T00:00:00Z`),
  );
}

/** "19": the day of the month of a plain calendar date, for the day strip. */
export function formatDayKeyNumber(dayKey: string, locale: string): string {
  return scheduleFormatter("dayOfMonth", locale, "UTC").format(
    new Date(`${dayKey}T00:00:00Z`),
  );
}

/** "September 2026": the month label beside the day strip. */
export function formatDayKeyMonth(dayKey: string, locale: string): string {
  return scheduleFormatter("monthYear", locale, "UTC").format(
    new Date(`${dayKey}T00:00:00Z`),
  );
}

/**
 * The clock split from its day period, for a time column that sets "2:00"
 * large and "PM" small. Keep the complete localized label for speech and
 * for locales where the day period comes first, such as "午後2:00".
 */
export function formatClockParts(
  isoString: string,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): { clock: string; dayPeriod?: string; label: string } {
  const value = new Date(isoString);
  if (Number.isNaN(value.getTime())) return { clock: "", label: "" };
  const parts = scheduleFormatter(
    "time",
    locale,
    timeZone,
    hour12,
  ).formatToParts(value);
  const label = parts.map((part) => part.value).join("");
  const dayPeriod = parts.find((part) => part.type === "dayPeriod")?.value;
  if (!dayPeriod) return { clock: label, label };
  const clock = parts
    .filter((part) => part.type !== "dayPeriod")
    .map((part) => part.value)
    .join("")
    .trim();
  return { clock, dayPeriod, label };
}

/** Whole minutes between start and end, or null when the end is unknown or invalid. */
export function eventDurationMinutes(
  startIso: string,
  endIso: string | null,
): number | null {
  if (!endIso) return null;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return null;
  return Math.round((end - start) / 60_000);
}
