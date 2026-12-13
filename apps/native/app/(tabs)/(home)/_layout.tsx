import { Stack } from "expo-router";
import { useTheme } from "expo-router/react-navigation";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FORM_PRESENTED_AS_SHEET } from "@/components/FormModalHeader.shared";
import { ScreenErrorFallback } from "@/lib/error-fallback";
import { peekDetent } from "@/lib/sheet-detents";

export const unstable_settings = {
  anchor: "index",
};

// iOS gets a detented sheet; Android gets a full-screen modal. A sheet on
// Android re-lays-out when the keyboard opens, which clipped the form's header
// row down to unreadable slivers of Cancel and Save. Full-screen is also the
// Material 3 full-screen-dialog pattern.
const FORM_PRESENTATION = FORM_PRESENTED_AS_SHEET ? "formSheet" : "modal";

// Android forms retain their in-content FormModalHeader for the keyboard-safe
// modal layout; showing a native header too would duplicate its controls.
const FORM_HEADER_SHOWN = process.env.EXPO_OS === "ios";

export default function HomeLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // The scrolling sheets open at a phone fraction on a narrow window and at a
  // height in points on a wide one, so an iPad does not open them with a large
  // empty band under the content. Read on every render so a rotation or a
  // window resize recomputes them.
  const { width, height } = useWindowDimensions();
  const { top: topInset } = useSafeAreaInsets();
  const eventPeek = peekDetent({
    width,
    height,
    topInset,
    phoneFraction: 0.7,
    targetPt: 670,
  });
  const comparePeek = peekDetent({
    width,
    height,
    topInset,
    phoneFraction: 0.75,
    targetPt: 720,
  });

  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: colors.background },
        headerBackButtonDisplayMode: "minimal",
        headerLargeTitleEnabled: process.env.EXPO_OS === "ios",
        headerLargeTitleShadowVisible: false,
        headerShadowVisible: false,
        headerTintColor: colors.text,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: t("home.title"),
        }}
      />
      <Stack.Screen
        name="convention/[id]"
        options={{ title: t("convention.loadingTitle") }}
      />
      <Stack.Screen
        name="convention/find"
        options={{ title: t("catalog.title") }}
      />
      <Stack.Screen
        name="convention/find/[slug]"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="convention/create"
        options={{
          title: t("convention.new"),
          headerLargeTitleEnabled: false,
          headerShown: FORM_HEADER_SHOWN,
          presentation: "fullScreenModal",
        }}
      />
      <Stack.Screen
        name="convention/[id]/edit"
        options={{
          title: t("convention.edit"),
          headerLargeTitleEnabled: false,
          headerShown: FORM_HEADER_SHOWN,
          presentation: FORM_PRESENTATION,
          sheetAllowedDetents: [0.55, 0.85],
          // Opens tall. At 0.55 a form with several fields showed roughly its
          // first two, so the sheet arrived already needing to be dragged --
          // and the reader has to discover that before they can even read what
          // they are filling in. The short detent stays available for peeking
          // at the list behind.
          sheetInitialDetentIndex: 1,
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="convention/[id]/event/[eventId]"
        options={{
          headerShown: false,
          // Both platforms get a real sheet here — unlike the forms above,
          // this screen has no keyboard, so the Android formSheet re-layout
          // problem that pushed the forms to full-screen modals cannot occur.
          // The sheet scrolls (the whole description is shown), so it takes
          // fractional detents; fitToContents cannot measure a ScrollView.
          presentation: "formSheet",
          sheetAllowedDetents: [eventPeek, 1],
          sheetInitialDetentIndex: 0,
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="convention/[id]/event/[eventId]/visit"
        options={{
          // The iOS form uses this native header. Without a title, iOS shows
          // the route path ("convention/[id]/event/…") in its place.
          title: t("convention.visit.title"),
          headerLargeTitleEnabled: false,
          headerShown: FORM_HEADER_SHOWN,
          presentation: "fullScreenModal",
        }}
      />
      <Stack.Screen
        name="convention/[id]/compare"
        options={{
          headerShown: false,
          // A sheet on both platforms, like the event sheet: no keyboard, so
          // the Android re-layout problem that pushed the forms to full-screen
          // modals cannot occur. The cards scroll, so fractional detents
          // rather than fitToContents.
          presentation: "formSheet",
          sheetAllowedDetents: [comparePeek, 1],
          sheetInitialDetentIndex: 0,
          sheetGrabberVisible: true,
        }}
      />
      <Stack.Screen
        name="convention/[id]/import"
        options={{
          title: t("import.title"),
          headerLargeTitleEnabled: false,
          headerShadowVisible: false,
          headerShown: FORM_HEADER_SHOWN,
          presentation: FORM_PRESENTATION,
          sheetAllowedDetents: [0.5, 0.9, 1],
          // This screen is the worst offender at a short default: two source
          // sections, help, and then whatever the fetch produced. At 0.5 the
          // error, the preview and the import button all landed below the fold
          // -- a failed fetch scrolled its own explanation out of sight, which
          // read as the button doing nothing.
          sheetInitialDetentIndex: 1,
          sheetGrabberVisible: true,
        }}
      />
    </Stack>
  );
}

// A throw in this layout itself cannot reach the per-screen boundary the root
// layout provides, so it needs its own. Leaf screens under it are already
// covered and keep their chrome.
export const ErrorBoundary = ScreenErrorFallback;
