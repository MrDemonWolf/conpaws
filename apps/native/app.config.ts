import type { ConfigContext, ExpoConfig } from "expo/config";
import nativeLocales from "./plugins/native-locales.json";

/**
 * Mirror of `src/lib/supported-locales.ts`, which is the source of truth.
 *
 * It cannot be imported: Expo transpiles this file by itself and resolves no
 * relative TypeScript imports from it ("Cannot find module's./src/lib/...").
 * `src/lib/supported-locales.test.ts` fails when the two lists diverge, which
 * is the part that actually matters -- this was hardcoded to 8 entries while
 * the app shipped 23, so the App Store listing under-reported its own
 * language support.
 */
const SUPPORTED_LOCALES = [
  "en",
  "es-419",
  "es-ES",
  "pt-BR",
  "pt-PT",
  "ja",
  "zh-TW",
  "zh-CN",
  "ko",
  "de",
  "fr",
  "pl",
  "it",
  "nl",
  "ms",
  "sv",
  "da",
  "nb",
  "fi",
  "cs",
  "hu",
  "uk",
  "ru",
];

// The OS presents these strings before the app can load a saved language.
// expo-widgets uses English literals as iOS lookup keys and resource IDs on
// Android. Leave the localized widget content to the existing Swift bridge.
const english = nativeLocales.en;
const locales = Object.fromEntries(
  Object.entries(nativeLocales).map(([locale, copy]) => [
    locale,
    {
      ios: {
        NSMotionUsageDescription: copy.motionUsage,
        "Localizable.strings": {
          [english.description]: copy.description,
          [english.configuration]: copy.configuration,
          [english.convention]: copy.convention,
          [english.display]: copy.display,
          [english.automatic]: copy.automatic,
          [english.countdown]: copy.countdown,
          [english.nextEvent]: copy.nextEvent,
        },
      },
      android: { con_paws_widget_description: copy.description },
    },
  ]),
);

const APP_VARIANT = process.env.APP_VARIANT ?? "production";
const EAS_PROJECT_ID = "0ad7171c-1b3e-48b2-a806-554aeea30048";

if (!["development", "preview", "production"].includes(APP_VARIANT)) {
  throw new Error(`Invalid APP_VARIANT: ${APP_VARIANT}`);
}

const getBundleId = (): string => {
  return APP_VARIANT === "development"
    ? "com.mrdemonwolf.conpaws.dev"
    : "com.mrdemonwolf.conpaws";
};

const getScheme = (): string => {
  return APP_VARIANT === "development" ? "conpaws-dev" : "conpaws";
};

/**
 * Local build number. Native release CI writes 1000 + its workflow run number
 * into its temporary checkout before prebuild, shared across dev and main.
 * Never commit CI numbers or enable an EAS remote counter. After CI activation,
 * local uploads may only use a failed run's unused reserved number; see
 * https://app.notion.com/p/408d61481c7b8197a680fcb3c271e969
 * Local development can still use `bun run ship:prep`.
 */
const BUILD_NUMBER = 213;

const getVariantPng = (name: string): string =>
  `./assets/images/${name}${APP_VARIANT === "development" ? "-development" : ""}.png`;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "ConPaws",
  locales,
  slug: "conpaws",
  owner: "mrdemonwolf-org",
  version: "1.0.0",
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: getVariantPng("icon"),
  scheme: getScheme(),
  extra: {
    appVariant: APP_VARIANT,
    eas: {
      projectId: EAS_PROJECT_ID,
      build: {
        experimental: {
          ios: {
            appExtensions: [
              {
                targetName: "ExpoWidgetsTarget",
                bundleIdentifier: `${getBundleId()}.widgets`,
                entitlements: {
                  "com.apple.security.application-groups": [
                    `group.${getBundleId()}`,
                  ],
                },
              },
              {
                targetName: "ConPawsWatch",
                bundleIdentifier: `${getBundleId()}.watchkitapp`,
                entitlements: {
                  "com.apple.security.application-groups": [
                    `group.${getBundleId()}`,
                  ],
                },
              },
              {
                targetName: "ConPawsWatchWidgetExtension",
                bundleIdentifier: `${getBundleId()}.watchkitapp.widgets`,
                entitlements: {
                  "com.apple.security.application-groups": [
                    `group.${getBundleId()}`,
                  ],
                },
              },
            ],
          },
        },
      },
    },
  },
  ios: {
    appleTeamId: "HBB7T99U79",
    buildNumber: String(BUILD_NUMBER),
    icon:
      APP_VARIANT === "development"
        ? "./assets/images/ConPaws-development.icon"
        : "./assets/images/ConPaws.icon",
    supportsTablet: true,
    bundleIdentifier: getBundleId(),
    entitlements: {
      "com.apple.security.application-groups": [`group.${getBundleId()}`],
    },
    infoPlist: {
      // Which variant produced this binary, readable from the built artifact.
      //
      // preview and production share a bundle identifier and an icon, so
      // nothing on the Home Screen tells them apart. Preview turns on the
      // debug menu, fixture data and the UI gallery
      // via developerToolsEnabled(). Shipping one to a *public* TestFlight
      // would hand those to the public. Nothing else survives prebuild to
      // distinguish them, so the variant is written here and
      // `scripts/build-number.mjs --check` refuses a preview archive.
      // Release guide: https://app.notion.com/p/408d61481c7b8197a680fcb3c271e969
      ConPawsBuildVariant: APP_VARIANT,
    },
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
          NSPrivacyAccessedAPITypeReasons: ["1C8F.1"],
        },
      ],
      // Release builds send crash reports to Sentry (src/lib/error-reporting.ts).
      // Declared here so Xcode's privacy report matches the App Store Connect
      // label: crash and diagnostic data, not linked to the person, not used for
      // tracking. Nothing else leaves the device; there is no account.
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        {
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeCrashData",
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: [
            "NSPrivacyCollectedDataTypePurposeAppFunctionality",
          ],
        },
        {
          NSPrivacyCollectedDataType:
            "NSPrivacyCollectedDataTypeOtherDiagnosticData",
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: [
            "NSPrivacyCollectedDataTypePurposeAppFunctionality",
          ],
        },
      ],
    },
    config: {
      // ConPaws only talks HTTPS, which is exempt encryption under US export
      // rules, so it needs no export compliance documentation. This writes
      // ITSAppUsesNonExemptEncryption into Info.plist; without it App Store
      // Connect asks the export question on every upload and holds the build.
      usesNonExemptEncryption: false,
    },
  },
  android: {
    icon: getVariantPng("icon"),
    versionCode: BUILD_NUMBER,
    // No SCHEDULE_EXACT_ALARM. It was declared here and never requested or
    // checked anywhere in the app, which on Android 14 and newer means it was
    // simply denied: the permission stopped being granted on install for apps
    // whose core purpose is not an alarm clock or calendar, and nothing in
    // ConPaws opens the settings screen that would let a user turn it on.
    //
    // Reminders do not need it. expo-notifications asks
    // `AlarmManager.canScheduleExactAlarms()` and falls back to
    // `setAndAllowWhileIdle` when the answer is no (ExpoSchedulingDelegate.kt),
    // so a reminder still fires -- Doze may just batch it a few minutes late.
    // That is already the behaviour on every Android 14+ device today; dropping
    // the declaration only removes a permission line from the Play listing and
    // the app-info screen, plus the policy declaration Google attaches to it.
    //
    // If reminder punctuality ever proves to matter more than that, the fix is
    // to request it properly -- ACTION_REQUEST_SCHEDULE_EXACT_ALARM plus the
    // Play declaration -- not to re-add the bare permission.
    permissions: [],
    // Permissions no ConPaws code path uses, removed from the merged manifest so
    // they never reach the Play listing or the Android app-info screen.
    //
    // The location pair comes from expo-location -- both its own library
    // manifest and its config plugin add it unconditionally. ConPaws only ever
    // forward-geocodes a city the user typed, and Android refuses to geocode at
    // all without a granted foreground-location permission, which ConPaws
    // deliberately never asks for (see the expo-location plugin entry below).
    // Removing the declarations therefore changes nothing at runtime: the
    // permission was already ungranted, and iOS geocoding needs no permission.
    //
    // The other three are Expo's bare-template "optional permissions" block.
    // File access here goes through the document picker and the app's own cache
    // directory, neither of which needs external storage, and the only thing
    // that wants SYSTEM_ALERT_WINDOW is React Native's debug FPS overlay -- a
    // dev-only tool, and not worth a "display over other apps" line on a store
    // listing.
    blockedPermissions: [
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
    adaptiveIcon: {
      foregroundImage: getVariantPng("android-icon-foreground"),
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: getVariantPng("android-icon-monochrome"),
    },
    package: getBundleId(),
    // SDK 58 targets Android 36, where edge-to-edge is enabled by default.
    // Opts into the Android 13+ back-preview animation. Expo's prebuild default
    // is `android:enableOnBackInvokedCallback="false"`, which switches it off
    // entirely. Safe to enable only because every form now guards its own exit
    // through useUnsavedChangesGuard -- without that, an easier-to-trigger back
    // gesture would just make silent data loss easier to trigger too.
    predictiveBackGestureEnabled: true,
  },
  web: {
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "./plugins/withSwiftHeaders.js",
    // Run before generators so its post-generation mods preserve the existing identities.
    "./plugins/withConPawsWidgets.js",
    ["@bacons/apple-targets", { match: "{watch,watch-widget}" }],
    [
      "expo-widgets",
      {
        bundleIdentifier: `${getBundleId()}.widgets`,
        groupIdentifier: `group.${getBundleId()}`,
        enableAndroid: true,
        enablePushNotifications: false,
        widgets: [
          {
            name: "ConPawsWidget",
            displayName: "ConPaws",
            description: english.description,
            ios: {
              supportedFamilies: [
                "systemSmall",
                "systemMedium",
                "systemLarge",
                "accessoryCircular",
                "accessoryRectangular",
                "accessoryInline",
              ],
              initialLayout: "./src/widgets/ConPawsWidget.ios.tsx",
              configuration: {
                title: "ConPaws",
                parameters: {
                  convention: {
                    title: english.convention,
                    type: "enum",
                    dynamic: true,
                    default: "current",
                    values: [{ name: english.automatic, value: "current" }],
                  },
                  mode: {
                    title: english.display,
                    type: "enum",
                    default: "automatic",
                    values: [
                      { name: english.automatic, value: "automatic" },
                      { name: english.countdown, value: "countdown" },
                      { name: english.nextEvent, value: "nextEvent" },
                    ],
                  },
                },
              },
            },
            android: {
              initialLayout: "./src/widgets/ConPawsWidget.android.tsx",
              targetCellWidth: 4,
              targetCellHeight: 3,
              minHeight: 220,
              resizeMode: "both",
            },
          },
        ],
      },
    ],
    "expo-sqlite",
    // expo-location is autolinked, so this entry exists only to pass props. Left
    // at its defaults the plugin writes four purpose strings into Info.plist --
    // three location ones, including background "Always", plus Motion &
    // Fitness -- all carrying its placeholder text. ConPaws raises none of those
    // prompts: it calls Location.geocodeAsync on a typed city, which needs no
    // authorization on iOS.
    //
    // The three location keys are deleted with `false`, because a purpose string
    // for a prompt the app cannot show is what App Review asks about under 5.1.1.
    // Motion is different and must stay -- see the note on it below.
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        locationWhenInUsePermission: false,
        // Also a purpose string for a prompt ConPaws never shows: the plugin
        // otherwise adds a precise-location dictionary with placeholder text.
        locationFullAccuracyPermission: false,
        // Not `false`. Deleting this key got build 204 rejected with
        // ITMS-90683: expo-location ships MotionActivityStreamer.swift, which
        // references CoreMotion, and Apple's static analysis requires a purpose
        // string for any referenced sensitive API whether or not the app calls
        // it. ConPaws never does -- it only forward-geocodes a typed city -- so
        // the string says exactly that rather than inventing a use.
        motionUsagePermission: english.motionUsage,
      },
    ],
    [
      "expo-localization",
      {
        // These become CFBundleLocalizations, which is what the App Store
        // listing advertises. See the SUPPORTED_LOCALES note at the top.
        supportedLocales: {
          ios: SUPPORTED_LOCALES,
          android: SUPPORTED_LOCALES,
        },
        // No shipped locale is right to left, so a Hebrew or Arabic device
        // falls back to English. Left on, Android mirrored that English layout
        // while iOS kept it left to right. Revisit when an RTL locale ships.
        supportsRTL: false,
      },
    ],
    [
      "expo-notifications",
      {
        icon: "./assets/images/notification-icon.png",
        color: "#0FACED",
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-icon.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: "#ffffff",
        dark: {
          backgroundColor: "#091533",
        },
      },
    ],
    // expo-dev-launcher writes NSLocalNetworkUsageDescription and the
    // _expo._tcp Bonjour service at prebuild, and its own "Strip Local Network
    // Keys for Release" build phase fails to take them back out again -- build
    // 204's Release archive shipped both. The development variant keeps them,
    // because that is the build that talks to Metro.
    ...(APP_VARIANT === "development"
      ? []
      : ["./plugins/withoutDevLauncherLocalNetwork.js"]),
    // Writes the Android upload-signing properties into the generated
    // android/gradle.properties, reading them from a file outside the repo.
    // They used to sit in ~/.gradle/gradle.properties, where they signed every
    // Android project on the machine. No-ops when that file is absent.
    "./plugins/withUploadSigning.js",
    // Turns on R8 for release builds. The template's build.gradle reads
    // `android.enableMinifyInReleaseBuilds` and defaults it to false, so every
    // build so far has shipped unminified. Set from a plugin because android/ is
    // regenerated by every prebuild. Play picks the mapping out of the bundle
    // automatically, so this also clears the console's deobfuscation warning.
    "./plugins/withReleaseMinify.js",
    "expo-document-picker",
    "expo-sharing",
    "expo-web-browser",
    // Org and project are not secret; naming them here writes sentry.properties
    // at prebuild so a local Xcode/Gradle build finds them without relying on
    // which .env file the bundler happened to load. The auth token stays in the
    // SENTRY_AUTH_TOKEN environment variable and is never committed.
    ...(APP_VARIANT === "development"
      ? []
      : [
          [
            "@sentry/react-native/expo",
            {
              organization: "mrdemonwolf",
              project: "conpaws",
              experimental_android: {
                enableAndroidGradlePlugin: true,
                autoUploadProguardMapping: true,
                uploadNativeSymbols: true,
                includeNativeSources: true,
              },
            },
          ] as [string, Record<string, unknown>],
        ]),
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});
