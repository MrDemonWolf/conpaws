/**
 * Time labels for the visit screen and the convention schedule row.
 *
 * Opening hours include the date, because a drop-in can span several days.
 * The row sits under a day heading, so it shows the clock. Both come from
 * this module: the clock is the shared schedule formatter, and opening hours
 * reuse that formatter's hour cycle.
 *
 * `hour12: true` follows the locale's preferred cycle. Japanese prefers h11,
 * which counts 0 to 11, so noon rendered as "午後0:30". Name h12 and h23 the
 * same way the shared schedule formatters do.
 */

import {
  formatEventEndTime,
  formatEventTime,
  scheduleFormatter,
} from "@/lib/event-time-format";

const openingHoursFormatters = new Map<string, Intl.DateTimeFormat>();

function hourCycleFor(
  locale: string,
  timeZone: string,
  hour12: boolean,
): "h12" | "h23" {
  const cycle = scheduleFormatter(
    "time",
    locale,
    timeZone,
    hour12,
  ).resolvedOptions().hourCycle;
  if (hour12 && cycle === "h12") return "h12";
  if (!hour12 && cycle === "h23") return "h23";
  return hour12 ? "h12" : "h23";
}

/** Medium date and short time for a drop-in's published window. Cached. */
export function openingHoursFormatter(
  locale: string,
  timeZone: string,
  hour12?: boolean,
): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${hour12 ?? ""}`;
  const cached = openingHoursFormatters.get(key);
  if (cached) return cached;

  const hourCycle =
    hour12 === undefined ? undefined : hourCycleFor(locale, timeZone, hour12);
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
    ...(hourCycle === undefined ? {} : { hourCycle }),
  });
  openingHoursFormatters.set(key, formatter);
  return formatter;
}

/** Clock time of a panel, in the convention zone. Same formatter as the row. */
export function formatVisitClock(
  isoString: string | null,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  return formatEventTime(isoString, timeZone, locale, hour12);
}

/**
 * End clock for a panel. Same formatter as the row, including the weekday
 * when the end falls on a later convention day.
 */
export function formatVisitEnd(
  startIso: string,
  endIso: string | null,
  timeZone: string,
  locale: string,
  hour12?: boolean,
): string {
  return formatEventEndTime(startIso, endIso, timeZone, locale, hour12);
}
