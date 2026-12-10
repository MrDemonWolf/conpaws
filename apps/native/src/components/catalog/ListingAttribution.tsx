import { useTranslation } from "react-i18next";
import { Linking, Pressable, View } from "react-native";
import { Text } from "@/components/ui";
import type { CatalogEdition } from "@/lib/catalog/types";

export function ListingAttribution({ edition }: { edition: CatalogEdition }) {
  const { t } = useTranslation();
  if (edition.providedBy === "organizer") return null;
  const officialUrl = edition.officialUrl;
  const claimUrl = `mailto:hello@conpaws.com?subject=${encodeURIComponent(`Claim ${edition.name} on ConPaws`)}`;
  return (
    <View className="gap-2 px-5 py-3">
      <Text variant="caption">{t("catalog.providedByStaff")}</Text>
      {officialUrl ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(officialUrl)}
        >
          <Text variant="caption" className="text-primary">
            {t("catalog.officialSite")}: {officialUrl}
          </Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="link"
        onPress={() => void Linking.openURL(claimUrl)}
      >
        <Text variant="caption" className="text-primary">
          {t("catalog.claimListing")}
        </Text>
      </Pressable>
    </View>
  );
}
