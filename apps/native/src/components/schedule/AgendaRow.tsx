import { memo } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { Badge, type BadgeVariant, PRESS_DIM, Text } from "@/components/ui";
import type { AgendaStatus } from "@/lib/agenda-gaps";
import { STACKED_FONT_SCALE } from "@/lib/text-scale";
import { cn } from "@/lib/utils";
import { TimelineEvent, type TimelinePosition } from "./ScheduleTimeline";

export interface AgendaRowProps {
  title: string;
  /** "2:00" */
  startClock: string;
  /** Full localized start time, including the day period and its spacing. */
  startLabel?: string;
  /** "PM", absent in 24-hour locales. */
  dayPeriod?: string;
  /** "Until 3:00 PM" */
  untilLabel?: string;
  room?: string;
  /** Shown on the pooled Schedule tab when more than one convention is saved. */
  contextLabel?: string;
  accentColor?: string | null;
  status: AgendaStatus;
  /** Spoken and shown for `now` and the two ended states. */
  statusLabel?: string;
  /** True when this row genuinely clashes with another saved event. */
  hasConflict?: boolean;
  /** Printed (and spoken) only when `hasConflict` is true. */
  conflictLabel?: string;
  feedStatusLabel?: string;
  reminderLabel?: string;
  ageBadge?: { variant: BadgeVariant; label: string };
  contentWarningLabel?: string;
  accessibilityHint?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  testID?: string;
  className?: string;
}

/**
 * One saved event on an agenda: a time column, the title, where and until
 * when, and only the badges that change a plan (now, ended, cancelled,
 * overlapping). The Schedule tab features one event on a timeline. My Plan
 * keeps its compact, swipeable rows.
 *
 * Stacks the time above the title at the accessibility sizes, for the same
 * reason `EventItem` does: the time column would otherwise squeeze the title
 * to a few letters.
 */
export const AgendaRow = memo(function AgendaRow(
  props: AgendaRowProps & { timeline?: TimelinePosition },
) {
  const {
    timeline,
    title,
    startClock,
    startLabel,
    dayPeriod,
    untilLabel,
    room,
    contextLabel,
    accentColor,
    status,
    statusLabel,
    hasConflict = false,
    conflictLabel: conflictLabelProp,
    feedStatusLabel,
    reminderLabel,
    ageBadge,
    contentWarningLabel,
    accessibilityHint,
    onPress,
    onLongPress,
    testID,
    className,
  } = props;
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale >= STACKED_FONT_SCALE;
  const ended = status === "ended" || status === "endedToday";
  const conflictLabel = hasConflict ? conflictLabelProp : undefined;
  const featured = timeline?.featured;
  const meta = [contextLabel, room, untilLabel].filter(Boolean).join(" · ");
  const localizedStart =
    startLabel ?? (dayPeriod ? `${startClock} ${dayPeriod}` : startClock);

  const accessibilityLabel = [
    featured?.label,
    featured?.day,
    feedStatusLabel,
    title,
    featured?.timeRange ?? localizedStart,
    featured ? undefined : untilLabel,
    ageBadge?.label,
    room,
    contextLabel,
    featured || feedStatusLabel ? undefined : statusLabel,
    reminderLabel,
    conflictLabel,
    contentWarningLabel,
  ]
    .filter(Boolean)
    .join(", ");

  const period = dayPeriod ? (
    <Text
      variant="caption"
      className={timeline ? "text-primary" : "tabular-nums"}
    >
      {dayPeriod}
    </Text>
  ) : null;
  const periodFirst = dayPeriod && localizedStart.startsWith(dayPeriod);
  const clock = (
    <>
      {periodFirst ? period : null}
      <Text
        variant={timeline ? "body" : "label"}
        className={cn("tabular-nums text-primary", timeline && "font-semibold")}
      >
        {startClock}
      </Text>
      {periodFirst ? null : period}
    </>
  );

  const notices = (
    <>
      {(!featured && status === "now") ||
      ended ||
      feedStatusLabel ||
      ageBadge ||
      reminderLabel ? (
        <View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="flex-row flex-wrap items-center gap-1.5"
        >
          {feedStatusLabel ? (
            <Badge variant="ended" emphasis="strong" label={feedStatusLabel} />
          ) : !featured && status === "now" && statusLabel ? (
            <Badge variant="active" emphasis="strong" label={statusLabel} />
          ) : ended && statusLabel ? (
            <Badge variant="ended" label={statusLabel} />
          ) : null}
          {ageBadge ? (
            <Badge
              variant={ageBadge.variant}
              emphasis="strong"
              label={ageBadge.label}
            />
          ) : null}
          {reminderLabel ? (
            <Badge variant="info" label={reminderLabel} />
          ) : null}
        </View>
      ) : null}
      {conflictLabel ? (
        <Text
          variant="caption"
          className={
            featured
              ? "font-semibold text-primary-foreground"
              : "text-destructive"
          }
        >
          {conflictLabel}
        </Text>
      ) : null}
      {timeline && contentWarningLabel ? (
        <Text
          variant="caption"
          className={featured ? "text-primary-foreground" : "text-foreground"}
        >
          {contentWarningLabel}
        </Text>
      ) : null}
    </>
  );

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      className={cn(
        timeline
          ? "min-h-[48px] px-4"
          : cn(
              "min-h-14 gap-3 border-border border-b px-4 py-3",
              stacked ? "flex-col" : "flex-row",
            ),
        PRESS_DIM,
        className,
      )}
    >
      {timeline ? (
        <TimelineEvent
          row={props}
          position={timeline}
          clock={clock}
          meta={meta}
          fontScale={fontScale}
        >
          {notices}
        </TimelineEvent>
      ) : (
        <>
          <View
            className={cn(
              "shrink-0",
              stacked ? "flex-row items-baseline gap-1" : "min-w-16 items-end",
            )}
          >
            {clock}
          </View>
          <View
            className={cn(
              "flex-row gap-3",
              stacked ? "self-stretch" : "flex-1",
            )}
          >
            {accentColor ? (
              <View
                className="w-1 self-stretch rounded-full"
                style={{ backgroundColor: accentColor }}
              />
            ) : null}
            <View className="flex-1 gap-1.5">
              <Text
                variant="label"
                className={cn(
                  "font-semibold",
                  (ended || feedStatusLabel !== undefined) &&
                    "text-muted-foreground",
                )}
              >
                {title}
              </Text>
              {meta ? (
                <Text variant="caption" numberOfLines={stacked ? undefined : 2}>
                  {meta}
                </Text>
              ) : null}
              {notices}
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
});
