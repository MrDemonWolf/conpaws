import { ArrowRight, Coffee, TriangleAlert } from "lucide-react-native";
import { memo, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { Text } from "@/components/ui";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import type { AgendaGap } from "@/lib/agenda-gaps";
import { themeTokens } from "@/lib/theme-tokens";
import { cn } from "@/lib/utils";

interface AgendaGapRowProps {
  gap: AgendaGap;
  label: string;
  /** The Schedule tab carries its clock gutter and rail through the break. */
  children?: ReactNode;
}

const gapIcons = {
  free: Coffee,
  overlap: TriangleAlert,
  backToBack: ArrowRight,
};

export const AgendaGapRow = memo(function AgendaGapRow({
  gap,
  label,
  children,
}: AgendaGapRowProps) {
  const { fontScale } = useWindowDimensions();
  const tokens = themeTokens[useResolvedColorScheme()];
  const overlap = gap.kind === "overlap";
  const Icon = gapIcons[gap.kind];
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      className="flex-row items-center px-4"
    >
      {children}
      <View className="flex-1 flex-row items-center gap-2 py-3">
        <Icon
          size={Math.min(24, Math.round(17 * Math.max(1, fontScale)))}
          color={overlap ? tokens.destructive : tokens.mutedForeground}
          accessible={false}
        />
        <Text
          variant="label"
          className={cn(
            "shrink tabular-nums",
            overlap ? "text-destructive" : "text-foreground opacity-75",
          )}
        >
          {label}
        </Text>
        <View className="h-px flex-1 bg-border" />
      </View>
    </View>
  );
});
