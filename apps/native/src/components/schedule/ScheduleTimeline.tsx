import {
  ArrowRight,
  ChevronRight,
  Clock,
  Coffee,
  MapPin,
  Star,
  TriangleAlert,
} from "lucide-react-native";
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Text } from "@/components/ui";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import type { AgendaGap } from "@/lib/agenda-gaps";
import { STACKED_FONT_SCALE } from "@/lib/text-scale";
import { themeTokens } from "@/lib/theme-tokens";
import { cn } from "@/lib/utils";
import type { AgendaRowProps } from "./AgendaRow";

export interface TimelinePosition {
  first: boolean;
  last: boolean;
  featured?: { label: string; timeRange: string };
}

// Each virtualized row draws its own segment. Gaps use the same clock width
// so the rail stays continuous as text wraps or Dynamic Type changes.
function clockWidth(fontScale: number) {
  return fontScale >= STACKED_FONT_SCALE
    ? 0
    : Math.round(56 * Math.max(1, fontScale));
}

function Rail({
  position,
  fontScale,
}: {
  position?: TimelinePosition;
  fontScale: number;
}) {
  return (
    <View className="w-[26px] items-center self-stretch">
      {position ? (
        <>
          <View
            className={cn("w-px", !position.first && "bg-primary opacity-70")}
            style={{ height: 3 + Math.round(11 * fontScale) }}
          />
          <View className="size-[10px] rounded-full border-2 border-primary bg-background" />
        </>
      ) : null}
      {!position?.last ? (
        <View className="w-px flex-1 bg-primary opacity-70" />
      ) : null}
    </View>
  );
}

export function TimelineGap({ gap, label }: { gap: AgendaGap; label: string }) {
  const { fontScale } = useWindowDimensions();
  const tokens = themeTokens[useResolvedColorScheme()];
  const overlap = gap.kind === "overlap";
  const Icon = overlap
    ? TriangleAlert
    : gap.kind === "free"
      ? Coffee
      : ArrowRight;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      className="flex-row items-center px-4"
    >
      <View style={{ width: clockWidth(fontScale) }} />
      <Rail fontScale={fontScale} />
      <Icon
        size={15}
        color={overlap ? tokens.destructive : tokens.mutedForeground}
      />
      <Text
        variant="caption"
        className={cn(
          "ms-2 flex-1 py-2",
          overlap ? "text-destructive" : "text-foreground opacity-75",
        )}
      >
        {label}
      </Text>
    </View>
  );
}

interface TimelineEventProps {
  row: AgendaRowProps;
  position: TimelinePosition;
  fontScale: number;
  clock: ReactNode;
  meta: string;
  children: ReactNode;
}

export function TimelineEvent({
  row,
  position,
  fontScale,
  clock,
  meta,
  children,
}: TimelineEventProps) {
  const { primaryForeground, mutedForeground } =
    themeTokens[useResolvedColorScheme()];
  const { featured } = position;
  if (featured) {
    return (
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="flex-row items-center gap-2 rounded-[20px] bg-primary px-4 py-3.5"
        style={{ borderCurve: "continuous" }}
      >
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-center gap-2">
            <Star
              size={15}
              fill={primaryForeground}
              color={primaryForeground}
            />
            <Text
              variant="caption"
              className="shrink font-semibold text-primary-foreground"
            >
              {featured.label}
            </Text>
          </View>
          <Text variant="h3" className="font-bold text-primary-foreground">
            {row.title}
          </Text>
          {row.contextLabel ? (
            <Text variant="caption" className="text-primary-foreground">
              {row.contextLabel}
            </Text>
          ) : null}
          <View className="flex-row flex-wrap gap-x-4 gap-y-2 pt-0.5">
            <View className="max-w-full flex-row items-center gap-1.5">
              <Clock size={15} color={primaryForeground} />
              <Text
                variant="caption"
                className="shrink font-semibold text-primary-foreground tabular-nums"
              >
                {featured.timeRange}
              </Text>
            </View>
            {row.room ? (
              <View className="max-w-full flex-row items-center gap-1.5">
                <MapPin size={15} color={primaryForeground} />
                <Text
                  variant="caption"
                  className="shrink font-semibold text-primary-foreground"
                >
                  {row.room}
                </Text>
              </View>
            ) : null}
          </View>
          {children}
        </View>
        <ChevronRight size={20} color={primaryForeground} />
      </View>
    );
  }

  const width = clockWidth(fontScale);
  const clockColumn = (
    <View
      className={
        width ? "items-end pt-2" : "flex-row flex-wrap items-baseline gap-x-1"
      }
      style={width ? { width } : undefined}
    >
      {clock}
    </View>
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row items-center"
    >
      {width ? <View className="self-start">{clockColumn}</View> : null}
      <Rail position={position} fontScale={fontScale} />
      <View className="me-1 flex-1 gap-1 py-2">
        {width ? null : clockColumn}
        <Text
          variant="body"
          className={cn("font-semibold", row.feedStatusLabel && "opacity-75")}
        >
          {row.title}
        </Text>
        {meta ? (
          <Text variant="caption" className="text-foreground opacity-75">
            {meta}
          </Text>
        ) : null}
        {children}
      </View>
      <ChevronRight size={18} color={mutedForeground} />
    </View>
  );
}
