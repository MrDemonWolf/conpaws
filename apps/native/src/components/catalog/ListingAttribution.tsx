import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Row, Text } from "@/components/ui";
import { useOpenLink } from "@/hooks/useOpenLink";
import type { CatalogEdition } from "@/lib/catalog/types";

export function SavedListingAttribution({
  convention,
}: {
  convention: {
    catalogSlug: string | null;
    name: string;
    providedBy: "conpaws_staff" | "organizer";
    officialUrl: string | null;
  };
}) {
  return convention.catalogSlug ? (
    <ListingAttribution
      edition={{
        name: convention.name,
        providedBy: convention.providedBy,
        officialUrl: convention.officialUrl ?? undefined,
      }}
    />
  ) : null;
}

export function ListingAttribution({
  edition,
}: {
  edition: Pick<CatalogEdition, "name" | "providedBy" | "officialUrl">;
}) {
  const { t } = useTranslation();
  const openLink = useOpenLink();
  if (edition.providedBy === "organizer") return null;
  const officialUrl = edition.officialUrl;
  return (
    <View className="gap-1 px-5 py-3">
      <Text variant="caption">{t("catalog.providedByStaff")}</Text>
      {officialUrl && /^https:\/\//i.test(officialUrl) ? (
        <Row
          accessibilityRole="link"
          accessibilityLabel={t("catalog.officialSite")}
          accessibilityHint={t("catalog.officialSiteHint")}
          onPress={() => openLink(officialUrl)}
          trailing={
            <Text
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              ↗
            </Text>
          }
        >
          <Text variant="caption" className="text-primary">
            {t("catalog.officialSite")}
          </Text>
        </Row>
      ) : null}
      <Row
        accessibilityRole="link"
        accessibilityLabel={t("catalog.claimListing")}
        accessibilityHint={t("catalog.claimListingHint")}
        onPress={() => {
          let subject = "";
          try {
            subject = `?subject=${encodeURIComponent(`Claim ${edition.name} on ConPaws`)}`;
          } catch {
            /* malformed name: the address still works */
          }
          openLink(`mailto:hello@conpaws.com${subject}`);
        }}
        trailing={
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            ↗
          </Text>
        }
      >
        <Text variant="caption" className="text-primary">
          {t("catalog.claimListing")}
        </Text>
      </Row>
      <Text variant="caption" className="text-muted-foreground">
        hello@conpaws.com
      </Text>
    </View>
  );
}
