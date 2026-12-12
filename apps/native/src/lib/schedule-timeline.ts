import { tzOffset } from "@date-fns/tz";
import type { TFunction } from "i18next";
import type { ConventionEvent } from "@/db/schema";
import {
  eventEndDayOffset,
  formatEventEndTime,
  scheduleFormatter,
} from "./event-time-format";
import {
  type PersonalScheduleDay,
  type PersonalScheduleEntry,
  spansMultipleConventions,
} from "./personal-schedule";

type VisibleEntry = PersonalScheduleEntry & {
  event: Pick<ConventionEvent, "feedStatus">;
};

/** The visible days already exclude finished events. Local dates can be out
 * of order across time zones, so choose the first live event by instant. */
export function scheduleOverview(
  days: readonly PersonalScheduleDay<VisibleEntry>[],
) {
  const entries = days.flatMap((day) => day.data);
  let featuredId: string | undefined;
  let earliest = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    if (entry.event.feedStatus !== null) continue;
    const start = Date.parse(entry.startTime);
    if (start < earliest) {
      earliest = start;
      featuredId = entry.id;
    }
  }
  return {
    featuredId,
    singleConvention: spansMultipleConventions(entries)
      ? undefined
      : entries[0],
  };
}

/** Keep the localized day period in its own language's position. A range
 * crossing midnight needs the ending weekday, even within a single hour. */
export function scheduleTimeRange(
  { startTime, endTime, timeZone }: PersonalScheduleEntry,
  locale: string,
  hour12: boolean | undefined,
  t: TFunction,
) {
  const formatter = scheduleFormatter("time", locale, timeZone, hour12);
  const start = Date.parse(startTime);
  const end = endTime ? Date.parse(endTime) : Number.NaN;
  if (!(end > start)) return formatter.format(start);
  if (!eventEndDayOffset(startTime, endTime, timeZone)) {
    // A repeated hour can otherwise collapse a whole event to one time.
    if (
      tzOffset(timeZone, new Date(start)) !== tzOffset(timeZone, new Date(end))
    ) {
      const clock = scheduleFormatter(
        "timeWithOffset",
        locale,
        timeZone,
        hour12,
      );
      return t("convention.eventTimeRange", {
        start: clock.format(start),
        end: clock.format(end),
      });
    }
    if (formatter.formatRange) return formatter.formatRange(start, end);
  }
  return t("convention.eventTimeRange", {
    start: formatter.format(start),
    end: formatEventEndTime(startTime, endTime, timeZone, locale, hour12),
  });
}
