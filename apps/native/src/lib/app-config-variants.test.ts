import type { ConfigContext } from "expo/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SUPPORTED_LANGUAGES } from "./supported-locales";

const loadConfig = async (
  variant: "development" | "preview" | "production",
) => {
  vi.resetModules();
  vi.stubEnv("APP_VARIANT", variant);
  const { default: createConfig } = await import("../../app.config");
  return createConfig({ config: {} } as ConfigContext);
};

afterEach(() => vi.unstubAllEnvs());

it("localizes the widget gallery and iOS purpose string in every shipped language", async () => {
  const { plugins, locales } = await loadConfig("production");
  expect(Object.keys(locales ?? {}).sort()).toEqual(
    [...SUPPORTED_LANGUAGES].sort(),
  );
  const options = (name: string) => {
    const plugin = plugins?.find(
      (entry) => Array.isArray(entry) && entry[0] === name,
    );
    if (!Array.isArray(plugin) || !plugin[1])
      throw new Error(`Missing ${name}`);
    return plugin[1];
  };
  const [widget] = options("expo-widgets").widgets;
  const { title, parameters } = widget.ios.configuration;
  // The generator adds " Configuration" to the intent title and uses the
  // English labels themselves as Localizable.strings lookup keys.
  const keys = new Set([
    widget.description,
    `${title} Configuration`,
    parameters.convention.title,
    parameters.mode.title,
    ...parameters.convention.values.map(({ name }: { name: string }) => name),
    ...parameters.mode.values.map(({ name }: { name: string }) => name),
  ]);
  const motion = options("expo-location").motionUsagePermission;
  for (const language of SUPPORTED_LANGUAGES) {
    const resource = locales?.[language];
    if (!resource || typeof resource === "string") throw new Error(language);
    const labels = resource.ios["Localizable.strings"];
    expect(new Set(Object.keys(labels)), language).toEqual(keys);
    for (const text of Object.values(labels))
      expect(text, language).toMatch(/\S/);
    const description = labels[widget.description];
    expect(resource.android.con_paws_widget_description, language).toBe(
      description,
    );
    expect(resource.ios.NSMotionUsageDescription, language).toContain(
      "ConPaws",
    );
    if (language === "en") {
      expect(description).toBe(widget.description);
      expect(resource.ios.NSMotionUsageDescription).toBe(motion);
    } else {
      expect(description, language).not.toBe(widget.description);
      expect(resource.ios.NSMotionUsageDescription, language).not.toBe(motion);
    }
  }
});

describe("app variants", () => {
  it.each([
    {
      variant: "development" as const,
      bundleId: "com.mrdemonwolf.conpaws.dev",
      scheme: "conpaws-dev",
      icon: "./assets/images/icon-development.png",
      iosIcon: "./assets/images/ConPaws-development.icon",
      foreground: "./assets/images/android-icon-foreground-development.png",
      monochrome: "./assets/images/android-icon-monochrome-development.png",
    },
    {
      variant: "preview" as const,
      bundleId: "com.mrdemonwolf.conpaws",
      scheme: "conpaws",
      icon: "./assets/images/icon.png",
      iosIcon: "./assets/images/ConPaws.icon",
      foreground: "./assets/images/android-icon-foreground.png",
      monochrome: "./assets/images/android-icon-monochrome.png",
    },
    {
      variant: "production" as const,
      bundleId: "com.mrdemonwolf.conpaws",
      scheme: "conpaws",
      icon: "./assets/images/icon.png",
      iosIcon: "./assets/images/ConPaws.icon",
      foreground: "./assets/images/android-icon-foreground.png",
      monochrome: "./assets/images/android-icon-monochrome.png",
    },
  ])("uses the $variant identity and icon", async (expected) => {
    const config = await loadConfig(expected.variant);

    expect(config.name).toBe("ConPaws");
    expect(config.extra?.appVariant).toBe(expected.variant);
    expect(config.ios?.bundleIdentifier).toBe(expected.bundleId);
    expect(config.android?.package).toBe(expected.bundleId);
    expect(config.scheme).toBe(expected.scheme);
    expect(config.icon).toBe(expected.icon);
    expect(config.android?.adaptiveIcon?.foregroundImage).toBe(
      expected.foreground,
    );
    expect(config.android?.adaptiveIcon?.monochromeImage).toBe(
      expected.monochrome,
    );
    expect(config.ios?.icon).toBe(expected.iosIcon);
    expect(config.extra?.eas.build.experimental.ios.appExtensions).toEqual(
      ["ExpoWidgetsTarget", "ConPawsWatch", "ConPawsWatchWidgetExtension"].map(
        (targetName, index) => ({
          targetName,
          bundleIdentifier: `${expected.bundleId}${
            [".widgets", ".watchkitapp", ".watchkitapp.widgets"][index]
          }`,
          entitlements: {
            "com.apple.security.application-groups": [
              `group.${expected.bundleId}`,
            ],
          },
        }),
      ),
    );
  });

  // No shipped locale is right to left, so an Android phone set to Hebrew or
  // Arabic falls back to English. Left to default, the plugin still let
  // Android mirror that English layout, while iOS kept it left to right.
  it.each(["development" as const, "preview" as const, "production" as const])(
    "keeps the $0 layout left to right on every platform",
    async (variant) => {
      const config = await loadConfig(variant);
      const localization = config.plugins?.find(
        (plugin) => Array.isArray(plugin) && plugin[0] === "expo-localization",
      );

      expect(Array.isArray(localization) ? localization[1] : undefined).toEqual(
        expect.objectContaining({ supportsRTL: false }),
      );
    },
  );
});
