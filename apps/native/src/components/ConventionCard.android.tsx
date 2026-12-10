import { Pressable, View } from "react-native";
import { PRESS_DIM, Text } from "@/components/ui";
import type {
  ConventionRowAction,
  ConventionRowActionId,
} from "@/lib/convention-row-actions";
import { cn } from "@/lib/utils";
import { ConventionRowMenu } from "./ConventionRowMenu.android";

interface ConventionCardProps {
  name: string;
  dateRange: string;
  status: "upcoming" | "active" | "ended";
  statusLabel: string;
  staffLabel?: string;
  onPress: () => void;
  actions: readonly ConventionRowAction[];
  onAction: (action: ConventionRowActionId) => void;
  moreAccessibilityLabel: string;
}

const statusStyles: Record<ConventionCardProps["status"], string> = {
  upcoming: "text-foreground",
  active: "text-primary",
  ended: "text-muted-foreground",
};

const statusContainerStyles: Record<ConventionCardProps["status"], string> = {
  upcoming: "bg-secondary",
  active: "bg-primary/10",
  ended: "bg-muted",
};

export function ConventionCard({
  name,
  dateRange,
  status,
  statusLabel,
  staffLabel,
  onPress,
  actions,
  onAction,
  moreAccessibilityLabel,
}: ConventionCardProps) {
  return (
    <View className="min-h-16 flex-row items-stretch">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${dateRange}, ${statusLabel}${staffLabel ? `, ${staffLabel}` : ""}`}
        onPress={onPress}
        className={cn(
          "flex-1 flex-row items-center gap-3 px-1 py-3",
          PRESS_DIM,
        )}
      >
        <View className="flex-1 gap-1">
          <Text variant="body" className="font-semibold">
            {name}
          </Text>
          {staffLabel ? (
            <Text variant="caption" className="text-muted-foreground">
              {staffLabel}
            </Text>
          ) : null}
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="caption">{dateRange}</Text>
            <View
              className={cn(
                "rounded-full px-2 py-0.5",
                statusContainerStyles[status],
              )}
              style={{ borderCurve: "continuous" }}
            >
              <Text variant="caption" className={statusStyles[status]}>
                {statusLabel}
              </Text>
            </View>
          </View>
        </View>
      </Pressable>
      <ConventionRowMenu
        actions={actions}
        accessibilityLabel={moreAccessibilityLabel}
        onAction={onAction}
      />
    </View>
  );
}
