import { tzOffset } from "@date-fns/tz";
import type { TFunction } from "i18next";
import type { ConventionEvent } from "@/db/schema";
import { type AgendaRowItem, buildAgendaRows } from "./agenda-gaps";
import { agendaExcerpt } from "./agenda-labels";
import { conventionDayKey } from "./convention-time";
import {
  eventEndDayOffset,
  formatEventDuration,
  formatEventEndTime,
  scheduleFormatter,
} from "./event-time-format";
import {
  type PersonalScheduleDay,
  type PersonalScheduleEntry,
  spansMultipleConventions,
} from "./personal-schedule";
import { isTimedSession, timedSessionMinutes } from "./schedule-browse";

type VisibleEntry = PersonalScheduleEntry & {
  event: Pick<ConventionEvent, "feedStatus" | "title">;
};

export function buildScheduleTimeline<T extends VisibleEntry>(
  days: readonly PersonalScheduleDay<T>[],
  now: Date,
) {
  return days.map((day, index) => {
    const timeZone = day.data[0]?.timeZone ?? "UTC";
    return {
      key: day.key,
      data: buildAgendaRows(day.data, {
        nowMs: now.getTime(),
        timeZone,
        todayKey: conventionDayKey(now, timeZone),
        previousDay: days[index - 1]?.data,
        titleOf: (entry) => entry.event.title,
        measurable: ({ startTime, endTime, event }) =>
          isTimedSession({ startTime, endTime, feedStatus: event.feedStatus }),
      }),
    };
  });
}

export interface ScheduleSection<T extends PersonalScheduleEntry> {
  key: string;
  data: AgendaRowItem<T>[];
}

/** Extra context for the open layout. A warning keeps the description inside
 * event details, and a drop-in's opening hours are not the length of a visit. */
export function scheduleDetails(
  event: Pick<
    ConventionEvent,
    | "title"
    | "room"
    | "category"
    | "description"
    | "contentWarning"
    | "isAgeRestricted"
    | "ageRating"
    | "startTime"
    | "endTime"
    | "feedStatus"
  >,
  t: TFunction,
) {
  const minutes = timedSessionMinutes(event);
  const category = event.category?.trim();
  const sensitive =
    event.contentWarning ||
    event.isAgeRestricted ||
    event.ageRating === "adult" ||
    event.ageRating === "mature";
  return {
    meta: [
      category !== event.room?.trim() && category !== event.title.trim()
        ? category
        : null,
      minutes ? formatEventDuration(minutes, t) : null,
    ]
      .filter(Boolean)
      .join(" · "),
    description: sensitive
      ? undefined
      : agendaExcerpt(event.title, event.description),
  };
}

/** Count the featured event once, but only link to rows still in the other
 * pane. A later start can finish earlier than a session it overlaps. */
export function scheduleDays(
  days: readonly PersonalScheduleDay<VisibleEntry>[],
  featuredId: string,
) {
  return days.flatMap(({ key, data }) => {
    const live = data.filter((row) => row.event.feedStatus === null);
    if (!live.length) return [];
    let last: VisibleEntry | undefined;
    let latestEnd = -Infinity;
    for (const entry of live) {
      if (
        !entry.endTime ||
        entry.timeZone !== live[0].timeZone ||
        !timedSessionMinutes({ ...entry, feedStatus: entry.event.feedStatus })
      ) {
        last = undefined;
        break;
      }
      const end = Date.parse(entry.endTime);
      if (end > latestEnd) {
        last = entry;
        latestEnd = end;
      }
    }
    return [
      {
        key,
        count: live.length,
        targetId: live.find((entry) => entry.id !== featuredId)?.id,
        last,
      },
    ];
  });
}

/** Split only after building the entire timeline. A featured event may still
 * affect a later break, even on the following day. Keep its own gap beside it. */
export function splitScheduleTimeline<T extends PersonalScheduleEntry>(
  sections: ScheduleSection<T>[],
  featuredId: string | undefined,
) {
  if (!featuredId) return null;
  for (const section of sections) {
    const index = section.data.findIndex(
      (row) => row.kind === "agenda" && row.id === featuredId,
    );
    if (index < 0) continue;
    const row = section.data[index];
    if (row.kind !== "agenda") return null;
    const after = section.data[index + 1];
    const gap = after?.kind === "gap" ? after.gap : undefined;
    // In two panes the next start is no longer immediately below this break.
    // Anchor free time to the published clocks, never to a rounded duration.
    const following = section.data[index + 2];
    const freeTime =
      gap?.kind === "free" && row.entry.endTime && following?.kind === "agenda"
        ? {
            startTime: row.entry.endTime,
            endTime: following.entry.startTime,
            timeZone: row.entry.timeZone,
          }
        : undefined;
    const rest = section.data.slice();
    rest.splice(index, gap ? 2 : 1);
    const remaining = sections.flatMap((day) => {
      if (day !== section) return [day];
      return rest.length ? [{ ...day, data: rest }] : [];
    });
    return remaining.length
      ? { focus: { day: section.key, row, gap, freeTime }, sections: remaining }
      : null;
  }
  return null;
}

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

/** A break belongs to the featured event or the one visible convention.
 * After the last event, only open a convention if there is no ambiguity. */
export function dropInConventionId(
  entries: readonly PersonalScheduleEntry[],
  context: PersonalScheduleEntry | undefined,
) {
  if (context) return context.conventionId;
  return spansMultipleConventions(entries)
    ? undefined
    : entries[0]?.conventionId;
}

/** Keep the localized day period in its own language's position. A range
 * crossing midnight needs the ending weekday, even within a single hour. */
export function scheduleTimeRange(
  {
    startTime,
    endTime,
    timeZone,
  }: Pick<PersonalScheduleEntry, "startTime" | "endTime" | "timeZone">,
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
