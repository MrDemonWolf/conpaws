import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createInstance } from "i18next";
import { describe, expect, it } from "vitest";

import en from "./en.json";

const dir = __dirname;
const appRoot = path.join(dir, "../..");

type Json = { [key: string]: Json | string };

function flatten(value: Json, prefix = ""): string[] {
  return Object.entries(value).flatMap(([k, v]) =>
    typeof v === "object" && v !== null
      ? flatten(v, `${prefix}${k}.`)
      : [`${prefix}${k}`],
  );
}

const enKeys = flatten(en as unknown as Json);

const locales = readdirSync(dir)
  .filter((f) => f.endsWith(".json") && f !== "en.json")
  .map((f) => f.replace(/\.json$/, ""));

describe("locale catalogs", () => {
  it("ships more than just English", () => {
    expect(locales.length).toBe(22);
  });

  it.each(["en", ...locales])(
    "%s directs users to the actual Schedule tab",
    async (locale) => {
      const translation = JSON.parse(
        readFileSync(path.join(dir, `${locale}.json`), "utf8"),
      );
      const app = createInstance();
      await app.init({
        lng: locale,
        fallbackLng: false,
        resources: { [locale]: { translation } },
      });
      const hint = app.t("convention.scheduleHint.body");
      expect(hint).toContain(translation.schedule.title);
      expect(hint).not.toContain("$t(");
    },
  );

  it.each(locales)("%s has exactly the same keys as en", (locale) => {
    const catalog = JSON.parse(
      readFileSync(path.join(dir, `${locale}.json`), "utf8"),
    ) as Json;
    const keys = flatten(catalog);
    const withoutLocalePluralForms = (catalogKeys: string[]) =>
      catalogKeys.filter(
        (key) => !/_zero|_one|_two|_few|_many|_other$/.test(key),
      );
    expect(withoutLocalePluralForms(keys).sort()).toEqual(
      withoutLocalePluralForms(enKeys).sort(),
    );
  });

  it.each(locales)(
    "%s localizes the import source while retaining brand names",
    (locale) => {
      const catalog: typeof en = JSON.parse(
        readFileSync(path.join(dir, `${locale}.json`), "utf8"),
      );
      expect(catalog.import.feedSource.sched).toContain("Sched");
      expect(catalog.import.feedSource.sched).not.toBe(
        en.import.feedSource.sched,
      );
      expect(catalog.import.feedSource.generic).not.toBe(
        en.import.feedSource.generic,
      );
      expect(catalog.settings.about.copyright).toContain("ConPaws");
      expect(catalog.settings.about.copyright).toContain("MrDemonWolf, Inc.");
    },
  );
});

/**
 * Catches both directions of drift between the catalogs and the code.
 *
 * A key the code asks for and no catalog has renders as the raw dotted string
 * to the user — that shipped: `convention.scheduleUpdate.alsoMoved` was called
 * with `{ count }` while only `alsoMovedOne`/`alsoMovedMany` existed, so any
 * refresh that both moved and dropped saved panels printed the key itself.
 *
 * Keys nothing asks for are the cheaper direction: 38 of them (a whole removed
 * sign-in feature among them) sat translated into 23 languages.
 */
describe("catalog and code agree", () => {
  const source = execSync('find src app -name "*.ts" -o -name "*.tsx"', {
    cwd: appRoot,
    maxBuffer: 1e9,
  })
    .toString()
    .trim()
    .split("\n")
    .map((f) => readFileSync(path.join(appRoot, f), "utf8"))
    .join("\n");

  // Two scanners, because the two directions fail in opposite ways.
  //
  // A false positive in "unused" deletes a live string, so that direction is
  // permissive: any quoted occurrence anywhere counts as a use. Plenty of call
  // sites pick the key with a ternary inside t(), e.g.
  // `t(n === 1 ? "…movedOne" : "…movedMany")`, which no t(-anchored pattern
  // sees.
  //
  // A false positive in "missing" fails the build over a Sentry scope tag
  // ("import.apply") or a filename in a test ("import.tsx"), so that direction
  // is strict: only strings sitting directly in a t() call.
  const ANY_QUOTED = /["'`]([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["'`]/g;
  const mentioned = new Set([...source.matchAll(ANY_QUOTED)].map((m) => m[1]));

  const T_CALL =
    /\bt\(\s*["'`]([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)["'`]/g;
  const called = new Set([...source.matchAll(T_CALL)].map((m) => m[1]));

  // `t(\`prefix.${expr}\`)` covers every key under that prefix.
  const DYNAMIC = /`([a-zA-Z][a-zA-Z0-9_.]*\.)\$\{/g;
  const dynamicPrefixes = [...source.matchAll(DYNAMIC)].map((m) => m[1]);

  const covered = (key: string) => {
    const pluralBase = key.replace(/_(zero|one|two|few|many|other)$/, "");
    return (
      mentioned.has(key) ||
      (pluralBase !== key && mentioned.has(pluralBase)) ||
      dynamicPrefixes.some((p) => key.startsWith(p))
    );
  };

  it("has no key the code never asks for", () => {
    expect(enKeys.filter((k) => !covered(k))).toEqual([]);
  });

  it("has no literal t() key missing from the catalog", () => {
    const known = new Set(enKeys);
    // Plural and context suffixes resolve from a base key at runtime.
    const resolves = (k: string) =>
      known.has(k) ||
      known.has(`${k}_one`) ||
      known.has(`${k}_other`) ||
      [...known].some((c) => c.startsWith(`${k}.`));
    expect([...called].filter((k) => !resolves(k))).toEqual([]);
  });
});
