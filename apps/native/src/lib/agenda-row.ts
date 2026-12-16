import type { TFunction } from "i18next";
import type { AgendaRowProps } from "@/components/schedule/AgendaRow";
import type { ConventionEvent } from "@/db/schema";
import { ageBadgeFor } from "./age-badge";
import type { AgendaStatus } from "./agenda-gaps";
import {
  agendaStatusLabel,
  eventReminderLabel,
  feedStatusLabel,
} from "./agenda-labels";
import { type ColorScheme, categoryAccentColor } from "./category-color";
import { formatClockParts, formatEventEndTime } from "./event-time-format";

/** Both agendas display the planned visit times in the event's convention zone. */
export function agendaRowProps(
  event: ConventionEvent,
  status: AgendaStatus,
  options: {
    timeZone: string;
    locale: string;
    hour12?: boolean;
    colorScheme: ColorScheme;
    t: TFunction;
  },
): AgendaRowProps {
  const { timeZone, locale, hour12, colorScheme, t } = options;
  const { startTime, endTime } = event;
  const { clock, dayPeriod, label } = formatClockParts(
    startTime,
    timeZone,
    locale,
    hour12,
  );
  const end = formatEventEndTime(startTime, endTime, timeZone, locale, hour12);
  const age = ageBadgeFor(event.ageRating);
  return {
    title: event.title,
    startClock: clock,
    startLabel: label,
    dayPeriod,
    untilLabel: end ? t("convention.plan.until", { time: end }) : undefined,
    room: event.room ?? event.location ?? undefined,
    accentColor: categoryAccentColor(event.category, colorScheme),
    status,
    statusLabel: agendaStatusLabel(status, t),
    conflictLabel: t("convention.overlapLabel"),
    feedStatusLabel: feedStatusLabel(event.feedStatus, t) ?? undefined,
    reminderLabel: eventReminderLabel(event.reminderMinutes, t),
    ageBadge: age ? { variant: age.variant, label: t(age.key) } : undefined,
    contentWarningLabel: event.contentWarning
      ? t("convention.contentWarning")
      : undefined,
  };
}
