import { Redirect } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import { useResolvedColorScheme } from "@/hooks/useResolvedColorScheme";
import { ScreenErrorFallback } from "@/lib/error-fallback";
import { getNativeMaterialColors } from "@/lib/native-material-colors";
import { getCachedOnboardingFlag } from "@/lib/onboarding-storage";
import { STACKED_FONT_SCALE } from "@/lib/text-scale";

export default function TabsLayout() {
  const { fontScale } = useWindowDimensions();
  const { t } = useTranslation();
  const homeLabel = t(
    process.env.EXPO_OS === "android" && fontScale >= STACKED_FONT_SCALE
      ? "home.shortTitle"
      : "home.title",
  );
  const { colors } = useTheme();
  const materialColors = getNativeMaterialColors(useResolvedColorScheme());

  // Inbound links resolve straight into the tabs without passing app/index's
  // gate — a widget tap (conpaws://schedule) on a fresh install used to land
  // an un-onboarded user inside the app. The launch bootstrap primes this
  // cache before anything renders, so the read is synchronous; an unprimed
  // cache (fast refresh) falls open rather than re-running onboarding on
  // someone mid-session.
  if (getCachedOnboardingFlag() === false) {
    return <Redirect href="/(onboarding)/welcome" />;
  }

  return (
    <NativeTabs
      tintColor={colors.primary}
      backgroundColor={
        process.env.EXPO_OS === "android" ? colors.card : undefined
      }
      indicatorColor={materialColors?.secondaryContainer}
      minimizeBehavior="never"
      disableTransparentOnScrollEdge
    >
      <NativeTabs.Trigger name="(home)" accessibilityLabel={homeLabel}>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
        <NativeTabs.Trigger.Label>{homeLabel}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="schedule"
        accessibilityLabel={t("schedule.title")}
        testID="main-tab-schedule"
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "star", selected: "star.fill" }}
          md="star"
        />
        <NativeTabs.Trigger.Label>
          {t("schedule.title")}
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="settings"
        accessibilityLabel={t("common.settings")}
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "gearshape", selected: "gearshape.fill" }}
          md="settings"
        />
        <NativeTabs.Trigger.Label>
          {t("common.settings")}
        </NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

// A throw in this layout itself cannot reach the per-screen boundary the root
// layout provides, so it needs its own. Leaf screens under it are already
// covered and keep their chrome.
export const ErrorBoundary = ScreenErrorFallback;
