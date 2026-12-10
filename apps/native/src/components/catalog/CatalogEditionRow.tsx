import { useTranslation } from "react-i18next";
import { Badge, Row, Text } from "@/components/ui";
import type { CatalogEdition } from "@/lib/catalog/types";

export function CatalogEditionRow({
  edition,
  dateRange,
  scheduleReady,
  scheduleReadyLabel,
  scheduleNotYetLabel,
  onPress,
  focusable,
}: {
  edition: CatalogEdition;
  dateRange: string;
  scheduleReady: boolean;
  scheduleReadyLabel: string;
  scheduleNotYetLabel: string;
  onPress: () => void;
  /** False only for a pretend row inside a how-to picture. */
  focusable?: boolean;
}) {
  const { t } = useTranslation();
  const staffLabel = t("catalog.providedByStaff");
  return (
    <Row
      className="mx-4 mb-2 rounded-2xl border border-border bg-card px-4 py-3"
      onPress={onPress}
      focusable={focusable}
      accessibilityLabel={`${edition.name}, ${dateRange}, ${edition.city}${edition.providedBy === "organizer" ? "" : `, ${staffLabel}`}`}
    >
      <Text variant="headline">{edition.name}</Text>
      <Text variant="caption" className="pt-1 text-muted-foreground">
        {[dateRange, edition.city].filter(Boolean).join(" · ")}
      </Text>
      {edition.providedBy !== "organizer" ? (
        <Text variant="caption" className="pt-1 text-muted-foreground">
          {staffLabel}
        </Text>
      ) : null}
      <Badge
        variant={scheduleReady ? "info" : "neutral"}
        label={scheduleReady ? scheduleReadyLabel : scheduleNotYetLabel}
        className="mt-2 self-start"
      />
    </Row>
  );
}
