import { readFileSync } from "node:fs";
import path from "node:path";
import i18next from "i18next";
import { describe, expect, it } from "vitest";

describe("spoken day and license counts", () => {
  it.each([
    ["en", 1, "1 day", "1 panel", "1 package"],
    ["en", 2, "2 days", "2 panels", "2 packages"],
    ["fr", 0, "0 jour", "0 panels", "0 paquets"],
    ["cs", 2, "2 dny", "2 panely", "2 balíčky"],
    ["pl", 12, "12 dni", "12 paneli", "12 pakietów"],
    ["ru", 21, "21 день", "21 панель", "21 пакет"],
    ["uk", 22, "22 дні", "22 панелі", "22 пакети"],
  ] as const)(
    "%s renders the correct labels for %i",
    async (language, count, days, panels, packages) => {
      const translation = JSON.parse(
        readFileSync(path.join(__dirname, `${language}.json`), "utf8"),
      );
      const instance = i18next.createInstance();
      await instance.init({
        lng: language,
        fallbackLng: false,
        resources: { [language]: { translation } },
      });
      expect(
        instance.t("convention.browse.allDaysAccessibility", { count }),
      ).toContain(days);
      expect(
        instance.t("convention.browse.dayAccessibility", { count, day: "Fri" }),
      ).toBe(`Fri, ${panels}`);
      expect(instance.t("settings.licenses.packageCount", { count })).toBe(
        packages,
      );
    },
  );
});

describe("Slavic plural resources", () => {
  for (const language of ["ru", "pl", "cs", "uk"]) {
    const locale = JSON.parse(
      readFileSync(path.join(__dirname, `${language}.json`), "utf8"),
    );
    it(`${language} has count-aware convention and license forms`, () => {
      for (const key of ["one", "few", "many", "other"]) {
        expect(locale.convention[`longSpan_${key}`]).toEqual(
          expect.any(String),
        );
        expect(locale.settings.about[`licenseDescription_${key}`]).toEqual(
          expect.any(String),
        );
      }
    });

    it(`${language} selects grammatical forms by count`, async () => {
      const instance = i18next.createInstance();
      await instance.init({
        lng: language,
        resources: { [language]: { translation: locale } },
      });
      expect(instance.t("convention.longSpan", { count: 2 })).not.toBe(
        locale.convention.longSpan,
      );
      expect(
        instance.t("settings.about.licenseDescription", { count: 2 }),
      ).not.toBe(locale.settings.about.licenseDescription);
    });
  }
});
