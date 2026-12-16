import { ChevronRight } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Row, Text } from "@/components/ui";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { savedCountLabel } from "@/lib/agenda-labels";
import { formatDayKeyLabel, formatEventEndTime } from "@/lib/event-time-format";
import type { scheduleDays } from "@/lib/schedule-timeline";
import { themeTokens } from "@/lib/theme-tokens";

interface ScheduleDaysProps {
  days: ReturnType<typeof scheduleDays>;
  locale: string;
  hour12?: boolean;
  onJump: (eventId: string) => void;
}

/** Shortcuts beside a wide timeline. The full date stays available to speech. */
export function ScheduleDays({
  days,
  locale,
  hour12,
  onJump,
}: ScheduleDaysProps) {
  const { t } = useTranslation();
  const { mutedForeground } = themeTokens[useResolvedColorScheme()];
  if (!days.length) return null;
  return (
    <View className="mx-4">
      <Text variant="h3" className="mb-2">
        {t("convention.views.mine")}
      </Text>
      {days.map(({ key, count, last, targetId }) => {
        const saved = savedCountLabel(count, t);
        const until =
          last &&
          t("convention.plan.until", {
            time: formatEventEndTime(
              last.startTime,
              last.endTime,
              last.timeZone,
              locale,
              hour12,
            ),
          });
        const label = [formatDayKeyLabel(key, locale), saved, until]
          .filter(Boolean)
          .join(", ");
        const summary = (
          <View
            key={key}
            className="flex-row flex-wrap items-baseline gap-x-2 gap-y-1"
          >
            <Text
              variant="label"
              className="max-w-full min-w-[30%] font-semibold"
            >
              {formatDayKeyLabel(key, locale, "short")}
            </Text>
            <Text variant="label" className="max-w-full text-muted-foreground">
              {saved}
            </Text>
            {until ? (
              <Text variant="label" className="ms-auto max-w-full tabular-nums">
                {until}
              </Text>
            ) : null}
          </View>
        );
        const row = "justify-center border-border border-t py-2";
        return targetId ? (
          <Row
            key={key}
            testID={`schedule-day-${key}`}
            className={row}
            accessibilityLabel={label}
            trailing={<ChevronRight size={18} color={mutedForeground} />}
            onPress={() => onJump(targetId)}
          >
            {summary}
          </Row>
        ) : (
          <View key={key} accessible accessibilityLabel={label} className={row}>
            {summary}
          </View>
        );
      })}
    </View>
  );
}
