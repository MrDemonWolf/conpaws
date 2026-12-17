import type { TFunction } from "i18next";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { EventItem } from "@/components/EventItem";
import type { ConventionEvent } from "@/db/schema";
import { eventReminderLabel } from "@/lib/agenda-labels";
import type { ClusterPosition } from "@/lib/day-band";
import { getEventIndicators } from "@/lib/event-indicators";
import { timedSessionMinutes } from "@/lib/schedule-browse";
import { hapticLongPress, hapticTap } from "@/services/haptics";
import { formatVisitClock, formatVisitEnd } from "@/lib/visit-format";

export function getEventIndicatorLabels(
  event: Pick<ConventionEvent, "reminderMinutes" | "sourceUid">,
  t: TFunction,
): { provenanceLabel: string; reminderLabel?: string } {
  const { provenance } = getEventIndicators(event);

  return {
    provenanceLabel: t(`convention.eventSource.${provenance}`),
    reminderLabel: eventReminderLabel(event.reminderMinutes, t),
  };
}

export interface ConventionEventRowProps {
  event: ConventionEvent;
  timeZone: string;
  locale: string;
  hour12?: boolean;
  showProvenance: boolean;
  hasConflict: boolean;
  /** Overlap grouping from `overlapInfo`, forwarded to the row chrome. */
  overlapPosition?: ClusterPosition;
  overlapGroupSize?: number;
  overlapCount?: number;
  accentColor?: string | null;
  /**
   * Stable star handler. The row builds the action object itself: a fresh
   * object from the list would defeat this memo on every search keystroke.
   */
  onStarPress: (event: ConventionEvent) => void;
  savedLabel?: string;
  onSelect: (event: ConventionEvent) => void;
  /** Day-band background from the section renderer. */
  className?: string;
}

/**
 * One row of a convention schedule.
 *
 * Memoised on purpose: every prop is a primitive, the event object the query
 * cache hands back unchanged, or a stable callback, so typing in the search
 * bar repaints only the rows whose filtered position actually moved.
 */
export const ConventionEventRow = memo(function ConventionEventRow({
  event,
  timeZone,
  locale,
  hour12,
  showProvenance,
  hasConflict,
  overlapPosition,
  overlapGroupSize,
  overlapCount,
  accentColor,
  onStarPress,
  savedLabel,
  onSelect,
  className,
}: ConventionEventRowProps) {
  const { t } = useTranslation();
  const { provenanceLabel, reminderLabel } = getEventIndicatorLabels(event, t);
  const trailingAction = {
    label: t(
      event.isInSchedule ? "convention.unsaveAction" : "convention.saveAction",
      { title: event.title },
    ),
    selected: event.isInSchedule,
    onPress: () => onStarPress(event),
    testID: `convention-event-star-${event.id}`,
  };

  return (
    <EventItem
      testID={`convention-event-${event.id}`}
      className={className}
      title={event.title}
      startTime={formatVisitClock(event.startTime, timeZone, locale, hour12)}
      endTime={formatVisitEnd(
        event.startTime,
        event.endTime,
        timeZone,
        locale,
        hour12,
      )}
      durationMinutes={timedSessionMinutes(event)}
      room={event.room ?? event.location ?? undefined}
      category={event.category ?? undefined}
      description={event.description}
      ageRating={event.ageRating}
      isInSchedule={event.isInSchedule}
      reminderLabel={reminderLabel}
      provenanceLabel={showProvenance ? provenanceLabel : undefined}
      hasConflict={hasConflict}
      feedStatus={event.feedStatus}
      overlapPosition={overlapPosition}
      overlapGroupSize={overlapGroupSize}
      overlapCount={overlapCount}
      contentWarning={event.contentWarning}
      accentColor={accentColor}
      trailingAction={trailingAction}
      savedLabel={savedLabel}
      onPress={() => {
        hapticTap();
        onSelect(event);
      }}
      onLongPress={() => {
        hapticLongPress();
        onSelect(event);
      }}
    />
  );
});
