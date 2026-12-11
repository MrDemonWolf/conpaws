import { Check, Clock, MapPin } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Badge, PRESS_DIM, Text } from "@/components/ui";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { themeTokens } from "@/lib/theme-tokens";
import { cn } from "@/lib/utils";

export interface CompareCardProps {
  title: string;
  category?: string;
  accentColor?: string | null;
  timeRange: string;
  room?: string;
  summary?: string;
  inPlan: boolean;
  inPlanLabel: string;
  selected: boolean;
  /** "25 min overlaps your current choice" */
  overlapNote?: string;
  onSelect: () => void;
}

/** One option on the compare sheet, behaving as a radio button. */
export function CompareCard({
  title,
  category,
  accentColor,
  timeRange,
  room,
  summary: description,
  inPlan,
  inPlanLabel,
  selected,
  overlapNote,
  onSelect,
}: CompareCardProps) {
  const scheme = useResolvedColorScheme();
  const tokens = themeTokens[scheme];
  // Use the same short excerpt for speech and large text. A line limit would
  // hide more of the comparison as the font grows.
  const text = description?.trim().replace(/\s+/g, " ");
  const summary =
    text === title ? undefined : text?.replace(/^(.{100}).+$/u, "$1…");
  const accessibilityLabel = [
    title,
    timeRange,
    room,
    category,
    inPlan && inPlanLabel,
    overlapNote,
    summary,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onSelect}
      className={cn(
        "mx-4 gap-2 rounded-2xl border-2 bg-card p-4",
        selected ? "border-primary" : "border-transparent",
        PRESS_DIM,
      )}
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-start gap-2">
        <View className="flex-1 flex-row flex-wrap items-center gap-2">
          {category ? (
            <Text
              variant="caption"
              className="max-w-full grow font-semibold uppercase tracking-wide"
              style={accentColor ? { color: accentColor } : undefined}
            >
              {category}
            </Text>
          ) : null}
          {inPlan ? (
            <Badge
              className="max-w-full"
              variant="active"
              label={inPlanLabel}
            />
          ) : null}
        </View>
        <View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className={cn(
            "h-6 w-6 items-center justify-center rounded-full border-2",
            selected ? "border-primary bg-primary" : "border-muted-foreground",
          )}
        >
          {selected ? (
            <Check size={14} color={tokens.primaryForeground} strokeWidth={3} />
          ) : null}
        </View>
      </View>
      <Text variant="h3" accessibilityRole="none">
        {title}
      </Text>
      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1">
        <View className="max-w-full flex-row items-center gap-1.5">
          <Clock size={14} color={tokens.mutedForeground} />
          <Text variant="caption" className="shrink">
            {timeRange}
          </Text>
        </View>
        {room ? (
          <View className="max-w-full flex-row items-center gap-1.5">
            <MapPin size={14} color={tokens.mutedForeground} />
            <Text variant="caption" className="shrink">
              {room}
            </Text>
          </View>
        ) : null}
      </View>
      {summary ? (
        <Text variant="caption" className="text-foreground">
          {summary}
        </Text>
      ) : null}
      {overlapNote ? (
        <Text variant="caption" className="text-destructive">
          {overlapNote}
        </Text>
      ) : null}
    </Pressable>
  );
}
