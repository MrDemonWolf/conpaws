import StarIcon from "@expo/material-symbols/star.xml";
import { Icon } from "@expo/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  AppState,
  ScrollView,
  SectionList,
  useWindowDimensions,
  View,
} from "react-native";
import { ERROR_ICON } from "@/components/icons";
import { ReminderNoticeBanner } from "@/components/ReminderNoticeBanner";
import { SectionHeader } from "@/components/SectionHeader";
import { AgendaGapRow } from "@/components/schedule/AgendaGapRow";
import { AgendaRow } from "@/components/schedule/AgendaRow";
import { ScheduleDays } from "@/components/schedule/ScheduleDays";
import { TimelineGap } from "@/components/schedule/ScheduleTimeline";
import { TrackedEventBanner } from "@/components/TrackedEventBanner";
import {
  Button,
  EmptyState,
  ReadableColumn,
  ScheduleSkeleton,
  SkeletonUnderHeader,
  Text,
} from "@/components/ui";
import * as eventsRepo from "@/db/repositories/events";
import type { ConventionEvent } from "@/db/schema";
import { useContentWidth } from "@/hooks/useContentWidth";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { useSectionListJump } from "@/hooks/useSectionListJump";
import type { AgendaRowItem } from "@/lib/agenda-gaps";
import { agendaGapLabel } from "@/lib/agenda-labels";
import { agendaRowProps } from "@/lib/agenda-row";
import { ACTIONS_MAX } from "@/lib/content-width";
import { conventionQueryOptions } from "@/lib/convention-queries";
import { isValidTimeZone } from "@/lib/convention-time";
import { useHour12 } from "@/lib/device-clock";
import { getDeviceTimeZone } from "@/lib/display-time-zone";
import { plannedEvent } from "@/lib/drop-in-visit";
import { formatDayKeyLabel } from "@/lib/event-time-format";
import { currentLocale } from "@/lib/i18n";
import {
  groupPersonalScheduleByDay,
  hasEndedStarredEvents,
  type PersonalScheduleEntry,
} from "@/lib/personal-schedule";
import {
  getReminderReconciliation,
  resolveReminderNotice,
} from "@/lib/reminder-notice";
import { conflictingSavedIds } from "@/lib/schedule-browse";
import {
  canScrollSchedule,
  scheduleContentStyle,
  shouldBounceSchedule,
} from "@/lib/schedule-list-styles";
import {
  buildScheduleTimeline,
  dropInConventionId,
  type ScheduleSection,
  scheduleDays,
  scheduleDetails,
  scheduleOverview,
  scheduleTimeRange,
  splitScheduleTimeline,
} from "@/lib/schedule-timeline";
import { findSectionRow } from "@/lib/section-list-jump";
import { localizedTimeZoneName } from "@/lib/time-zone-name";
import { cn } from "@/lib/utils";

// A change of day can leave only the end of the previous event in view
// while the next sticky heading slides in. Keep that event as an anchor.
const SPLIT_VIEWABILITY = { itemVisiblePercentThreshold: 0 };

const EMPTY_ICON = Icon.select({
  ios: "star",
  android: StarIcon,
});

interface ScheduleEntry extends PersonalScheduleEntry {
  event: ConventionEvent;
}

type ScheduleRow = AgendaRowItem<ScheduleEntry>;

type DaySection = ScheduleSection<ScheduleEntry>;

/**
 * Every saved event across every convention, as one agenda: day headings,
 * the rows in time order, and the gaps between consecutive saved events of
 * the same convention. The walk between two conventions is not a break, so
 * no gap row is drawn across them.
 */
export default function ScheduleScreen() {
  const { conventionId } = useLocalSearchParams<{ conventionId?: string }>();
  const { t } = useTranslation();
  const locale = currentLocale();
  const colorScheme = useResolvedColorScheme();
  // iOS applies a Dynamic Type change to a running app, but a VirtualizedList
  // keeps the heights it measured for cells it has already built; the font
  // scale is part of `extraData` so those cells are rebuilt.
  const { fontScale } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const { listJump, listProps, jumpTo, highlightedKey } = useSectionListJump<
    ScheduleRow,
    DaySection
  >();
  // On a wide window the list lays its rows into a readable column; zero on a
  // phone in portrait.
  const { listPadding, panePadding } = useContentWidth();
  const hour12 = useHour12();
  const queryClient = useQueryClient();

  const {
    data: rows,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["schedule"],
    queryFn: eventsRepo.getAllInSchedule,
  });
  const { data: linkedConvention } = useQuery(
    conventionQueryOptions(conventionId),
  );

  // Stars are toggled from the convention screen and its sheets, so the
  // pooled list is stale by definition every time it comes back into view.
  // Keep time current while this tab stays open, too.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      const updateClock = () => setNow(new Date());
      updateClock();
      queryClient.invalidateQueries({ queryKey: ["schedule"] });
      const interval = setInterval(updateClock, 30_000);
      // Unlocking a phone can resume this tab without a navigation focus event.
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") updateClock();
      });
      return () => {
        clearInterval(interval);
        subscription.remove();
        listJump.cancel();
      };
    }, [queryClient, listJump]),
  );

  const entries = useMemo<ScheduleEntry[]>(() => {
    const deviceTimeZone = getDeviceTimeZone();

    return (rows ?? [])
      .map((row) => ({ ...row, event: plannedEvent(row.event) }))
      .filter((row) => row.event.isInSchedule)
      .filter((row) => !conventionId || row.event.conventionId === conventionId)
      .map((row) => ({
        id: row.event.id,
        conventionId: row.event.conventionId,
        conventionName: row.conventionName,
        timeZone: isValidTimeZone(row.conventionTimeZone)
          ? row.conventionTimeZone
          : deviceTimeZone,
        startTime: row.event.startTime,
        endTime: row.event.endTime,
        event: row.event,
      }));
  }, [conventionId, rows]);

  const days = useMemo(
    () => groupPersonalScheduleByDay(entries, now),
    [entries, now],
  );
  const caughtUpEntry = hasEndedStarredEvents(entries, days)
    ? entries[0]
    : undefined;

  const notificationPermission = useNotificationPermission();
  const reminderOverflow = getReminderReconciliation().overflow;
  const reminderNotice = resolveReminderNotice({
    permission: notificationPermission,
    reminderCount: entries.filter(
      (entry) => entry.event.reminderMinutes !== null,
    ).length,
    overflow: reminderOverflow,
  });
  const { featuredId, singleConvention } = useMemo(
    () => scheduleOverview(days),
    [days],
  );
  const showConventionName = !singleConvention;
  const zone = singleConvention?.timeZone;
  const zoneName = useMemo(
    () => (zone ? localizedTimeZoneName(zone, locale) : null),
    [zone, locale],
  );

  /**
   * Ids that genuinely clash. Decided with `conflictingSavedIds`, the same
   * rule the convention screen uses, over every live saved entry at once --
   * grouping by day first would miss a panel that runs past midnight into
   * the next day's first one. Drop-in programming never clashes.
   */
  const conflictingEventIds = useMemo(
    () => conflictingSavedIds(entries.map((entry) => entry.event)),
    [entries],
  );

  const timeline = useMemo<DaySection[]>(
    () => buildScheduleTimeline(days, now),
    [days, now],
  );
  const panes = useMemo(
    () => panePadding && splitScheduleTimeline(timeline, featuredId),
    [timeline, featuredId, panePadding],
  );
  const sections = panes?.sections ?? timeline;
  const focus = panes?.focus;
  const split = !!focus;
  const dayLinks = useMemo(
    () => (focus ? scheduleDays(days, focus.row.id) : []),
    [days, focus],
  );
  const firstId = sections[0]?.data[0]?.id;
  const layout = useRef({ split, firstId });
  useLayoutEffect(() => {
    if (layout.current.split !== split) {
      listJump.restoreSchedule(sections, layout.current.firstId);
    } else {
      listJump.refreshSchedule(sections);
    }
    layout.current = { split, firstId };
  }, [split, firstId, listJump, sections]);
  const contentKind = sections.length === 0 ? "empty" : "list";
  const contentContainerStyle = useMemo(
    () =>
      scheduleContentStyle(
        contentKind,
        focus && panePadding
          ? { paddingStart: 0, paddingEnd: panePadding.paddingEnd }
          : listPadding,
      ),
    [contentKind, listPadding, focus, panePadding],
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: DaySection }) => (
      <SectionHeader
        title={formatDayKeyLabel(section.key, locale)}
        className={cn(
          section === sections[0]
            ? "pt-2"
            : focus
              ? "border-border border-t pt-3"
              : "mx-4 mt-3 border-border border-t px-0 pt-3",
          focus && section.key === highlightedKey && "bg-info",
        )}
      />
    ),
    [focus, locale, sections, highlightedKey],
  );

  const renderRow = useCallback(
    (item: ScheduleRow, first: boolean, last: boolean, focusDay?: string) => {
      if (item.kind === "gap") {
        return (
          <TimelineGap gap={item.gap} label={agendaGapLabel(item.gap, t)} />
        );
      }
      const { entry, status } = item;
      const event = entry.event;
      return (
        <AgendaRow
          {...agendaRowProps(event, status, {
            timeZone: entry.timeZone,
            locale,
            hour12,
            colorScheme,
            t,
          })}
          timeline={{
            first,
            last,
            featured:
              event.id === featuredId
                ? {
                    label: t(
                      status === "now"
                        ? "convention.now.happeningNow"
                        : "convention.now.upNext",
                    ),
                    timeRange: scheduleTimeRange(entry, locale, hour12, t),
                    day: focusDay,
                  }
                : undefined,
          }}
          contextLabel={showConventionName ? entry.conventionName : undefined}
          hasConflict={conflictingEventIds.has(event.id)}
          accessibilityHint={t("schedule.openConventionHint")}
          // There is no standalone event screen -- the sheet that owns
          // stars and reminders lives on the convention. Send the row
          // there rather than inventing a second place to edit the same
          // event, opened on this panel's day with the row highlighted,
          // as a reminder tap does. `highlightAt` makes a second tap on the
          // same panel a new request: the convention screen is reused when it
          // is already open, and identical params would not move it.
          onPress={() =>
            router.push({
              pathname: "/convention/[id]",
              params: {
                id: entry.conventionId,
                highlightEventId: event.id,
                highlightAt: String(Date.now()),
              },
            })
          }
          testID={
            focusDay
              ? `schedule-focus-event-${event.id}`
              : `schedule-event-${event.id}`
          }
        />
      );
    },
    [
      colorScheme,
      conflictingEventIds,
      featuredId,
      hour12,
      locale,
      showConventionName,
      t,
    ],
  );

  if (isLoading) {
    return (
      <SkeletonUnderHeader>
        <ScheduleSkeleton />
      </SkeletonUnderHeader>
    );
  }

  if (isError) {
    return (
      <View className="flex-1 bg-background" style={listPadding}>
        <EmptyState
          icon={ERROR_ICON}
          title={t("schedule.loadError")}
          ctaLabel={t("common.retry")}
          onCta={() => {
            void refetch();
          }}
        />
      </View>
    );
  }

  const header =
    sections.length > 0 ? (
      <View className="pb-1">
        <Text
          variant={focus ? "label" : "caption"}
          className={
            focus ? "px-4 pt-3 text-foreground" : "px-4 pt-1 text-foreground"
          }
          accessibilityLabel={
            singleConvention && zoneName
              ? `${singleConvention.conventionName}, ${t("convention.timesShownIn", { timeZone: zoneName })}`
              : undefined
          }
        >
          {singleConvention && zoneName ? (
            <>
              <Text
                variant={focus ? "label" : "caption"}
                className="font-semibold text-foreground"
              >
                {singleConvention.conventionName}
              </Text>
              {" · "}
              {zoneName}
            </>
          ) : (
            t("schedule.timesShownInConventionTime")
          )}
        </Text>
        {/* Widget links open this tab, so keep reminder warnings near the top. */}
        <TrackedEventBanner />
        <ReminderNoticeBanner
          notice={reminderNotice}
          overflow={reminderOverflow}
        />
      </View>
    ) : undefined;
  const dropIns =
    entries.length > 0 ? (
      <ReadableColumn
        max={ACTIONS_MAX}
        className={focus ? "px-4 pt-1 pb-4" : "px-4 py-4"}
      >
        <Button
          variant="outline"
          onPress={() => {
            const id = dropInConventionId(
              entries,
              focus?.row.entry ?? singleConvention,
            );
            if (id) {
              router.push({
                pathname: "/convention/[id]",
                params: { id, dropIns: "1", highlightAt: String(Date.now()) },
              });
            } else {
              router.navigate("/(tabs)/(home)");
            }
          }}
        >
          {t("convention.browse.dropIn.find")}
        </Button>
      </ReadableColumn>
    ) : undefined;
  const details = focus && scheduleDetails(focus.row.entry.event, t);

  return (
    <View className="flex-1 flex-row bg-background" collapsable={false}>
      {focus && panePadding ? (
        <ScrollView
          testID="schedule-focus"
          className="flex-1"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{
            paddingStart: panePadding.paddingStart,
            paddingBottom: 16,
          }}
        >
          {header}
          <View className="pt-2">
            {renderRow(
              focus.row,
              true,
              true,
              formatDayKeyLabel(focus.day, locale),
            )}
          </View>
          {details?.meta ? (
            <Text
              variant="label"
              className="px-4 pt-4 font-semibold text-primary"
            >
              {details.meta}
            </Text>
          ) : null}
          {details?.description ? (
            <Text className="px-4 pt-2 pb-1">{details.description}</Text>
          ) : null}
          {focus.gap ? (
            <AgendaGapRow
              gap={focus.gap}
              label={[
                agendaGapLabel(focus.gap, t),
                focus.freeTime &&
                  scheduleTimeRange(focus.freeTime, locale, hour12, t),
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : null}
          {dropIns}
          <ScheduleDays
            days={dayLinks}
            locale={locale}
            hour12={hour12}
            onJump={(eventId) => {
              const row = findSectionRow(
                sections,
                (item) => item.id === eventId,
              );
              if (!row) return;
              const { id, ...indices } = row;
              const day = sections[indices.sectionIndex].key;
              jumpTo(indices, id, day, () => {
                AccessibilityInfo.announceForAccessibility(
                  formatDayKeyLabel(day, locale),
                );
              });
            }}
          />
        </ScrollView>
      ) : null}
      <SectionList<ScheduleRow, DaySection>
        // Changing sticky headers in place can leave a date floating over
        // its events. Rebuild only when the number of columns changes.
        key={split ? "columns" : "single"}
        {...listProps}
        viewabilityConfig={
          split ? SPLIT_VIEWABILITY : listProps.viewabilityConfig
        }
        className="flex-1"
        // Sticky dates attach to the list's top edge. The secondary pane must
        // start below the translucent iOS bar, including while it collapses.
        style={
          focus && process.env.EXPO_OS === "ios"
            ? { marginTop: headerHeight }
            : undefined
        }
        testID="schedule-timeline"
        alwaysBounceVertical={shouldBounceSchedule(sections, fontScale)}
        scrollEnabled={canScrollSchedule(sections.length > 0, fontScale)}
        sections={sections}
        keyExtractor={(row) => row.id}
        // Day headers and row times are formatted at render from values that
        // are not part of `sections`, and VirtualizedList reuses cached cells
        // whenever the data identity is unchanged. A joined string rather than
        // an object so the identity only changes when one of these does.
        extraData={`${locale}|${hour12}|${showConventionName}|${fontScale}|${featuredId ?? ""}|${colorScheme}`}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={contentContainerStyle}
        // The other pane keeps the next event's date visible even when this
        // list has reached a later day. Keep both dates in view.
        stickySectionHeadersEnabled={split}
        ListHeaderComponent={focus ? undefined : header}
        renderSectionHeader={renderSectionHeader}
        renderItem={({ item, index, section }) =>
          renderRow(item, index === 0, index === section.data.length - 1)
        }
        ListFooterComponent={focus ? undefined : dropIns}
        ListEmptyComponent={
          caughtUpEntry ? (
            <EmptyState
              icon={EMPTY_ICON}
              title={t("schedule.caughtUp.title")}
              subtitle={t("schedule.caughtUp.subtitle", {
                name: caughtUpEntry.conventionName,
              })}
              ctaLabel={t("schedule.caughtUp.cta")}
              onCta={() =>
                router.push(`/convention/${caughtUpEntry.conventionId}`)
              }
            />
          ) : linkedConvention ? (
            <EmptyState
              icon={EMPTY_ICON}
              title={t("schedule.conventionEmpty.title", {
                name: linkedConvention.name,
              })}
              subtitle={t("schedule.conventionEmpty.subtitle")}
              ctaLabel={t("schedule.conventionEmpty.cta")}
              onCta={() => router.push(`/convention/${linkedConvention.id}`)}
            />
          ) : (
            <EmptyState
              icon={EMPTY_ICON}
              title={t("schedule.empty.title")}
              subtitle={t("schedule.empty.subtitle")}
              ctaLabel={t("schedule.empty.cta")}
              // The Home tab, not "/" — the root route re-runs onboarding.
              onCta={() => router.navigate("/(tabs)/(home)")}
            />
          )
        }
      />
    </View>
  );
}
