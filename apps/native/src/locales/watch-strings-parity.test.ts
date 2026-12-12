import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { SUPPORTED_LANGUAGES } from "@/lib/supported-locales";

/**
 * The Watch's plan actions and reminder offsets reuse the phone's wording
 * rather than translating it a second time: "Remove from my plan" on the
 * wrist is the same button as on the phone, and a reminder reads the way the
 * phone's reminder picker offered it. The Swift table cannot read the JSON
 * catalogs, so the copies are held to them here, per field and per language.
 * A catalog's `{{minutes}}` is the table's `%@`.
 */
const WATCH_FIELDS = {
  scheduleTitle: "schedule.title",
  aboutThisPanel: "convention.panel.about",
  removeFromPlan: "convention.removeFromSchedule",
  addToPlan: "convention.addToSchedule",
  otherOptionsThisHour: "convention.now.otherOptions",
  remove: "common.remove",
  saved: "convention.savedLabel",
  ended: "convention.plan.status.ended",
  notChanged: "convention.scheduleUpdateErrorMessage",
  minutesBeforeFormat: "reminders.minutesBefore",
  hourBefore: "reminders.hourBefore",
  atEventTime: "reminders.atTime",
} as const;

/** i18next's one named value as the Swift table's positional `%@`. */
function swiftFormat(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const placeholders = value.match(/\{\{\w+\}\}/g) ?? [];
  if (placeholders.length > 1) {
    throw new Error(`"${value}" needs positional specifiers, not one %@`);
  }
  return value.replace(/\{\{\w+\}\}/, "%@");
}

const swift = readFileSync(
  path.join(__dirname, "../../targets/_shared/ConPawsStrings.swift"),
  "utf8",
);

/** `case zhTW = "zh-TW"` → { zhTW: "zh-TW" }; `case ja` → { ja: "ja" }. */
function languageCodes(): Map<string, string> {
  const body = swift.match(/enum ConPawsLanguage:[^{]+\{([\s\S]*?)\n\n/)?.[1];
  if (!body) throw new Error("Could not find enum ConPawsLanguage");
  return new Map(
    [...body.matchAll(/^\s*case (\w+)(?:\s*=\s*"([^"]+)")?\s*$/gm)].map(
      (match) => [match[1], match[2] ?? match[1]],
    ),
  );
}

/** Each Swift table's argument list, keyed by its language. */
function tables(source = swift): Map<string, string> {
  const codes = languageCodes();
  const result = new Map<string, string>();
  for (const match of source.matchAll(
    /private static let \w+ = (?:ConPawsStrings|WatchLibraryStrings)\(\n {4}language: \.(\w+),([\s\S]*?)\n {2}\)/g,
  )) {
    const code = codes.get(match[1]);
    if (code) result.set(code, match[2]);
  }
  return result;
}

function swiftValue(table: string, field: string): string | undefined {
  const literal = table.match(
    new RegExp(`^ {4}${field}: ("(?:[^"\\\\]|\\\\.)*"),$`, "m"),
  )?.[1];
  // A Swift string literal without interpolation reads the same as JSON.
  return literal === undefined ? undefined : JSON.parse(literal);
}

function catalogValue(code: string, key: string): unknown {
  const catalog = JSON.parse(
    readFileSync(path.join(__dirname, `${code}.json`), "utf8"),
  );
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object"
          ? (node as Record<string, unknown>)[part]
          : undefined,
      catalog,
    );
}

describe("Watch strings copied from the app catalogs", () => {
  const byLanguage = tables();
  const library = tables(
    readFileSync(
      path.join(__dirname, "../../targets/watch/WatchLibraryStrings.swift"),
      "utf8",
    ),
  );

  it.each(SUPPORTED_LANGUAGES)(
    "%s uses the same convention title and breaks on phone and Watch",
    (code) => {
      const table = library.get(code);
      expect(table).toBeDefined();
      expect(swiftValue(table ?? "", "conventionsTitle")).toBe(
        catalogValue(code, "home.title"),
      );
      const labels = catalogValue(code, "convention.plan.gap");
      expect(labels).toBeTypeOf("object");
      for (const [name, value] of Object.entries(
        labels as Record<string, string>,
      )) {
        const field = `gap${name.charAt(0).toUpperCase()}${name.slice(1)}`;
        expect(swiftValue(table ?? "", field), field).toBe(value);
      }
    },
  );

  it("has a table for every shipped language", () => {
    expect([...byLanguage.keys()].sort()).toEqual(
      [...SUPPORTED_LANGUAGES].sort(),
    );
  });

  it("declares every field on ConPawsStrings", () => {
    for (const field of Object.keys(WATCH_FIELDS)) {
      expect(swift).toMatch(new RegExp(`^ {2}let ${field}: String$`, "m"));
    }
  });

  // VoiceOver can say the start time before the event name. Both still
  // need to be present, even when the language changes their order.
  const formats = [...swift.matchAll(/^ {2}let (\w+Format): String$/gm)];
  function argumentsFor(language: string, field: string) {
    const value = swiftValue(byLanguage.get(language) ?? "", field);
    return value?.match(/%(?:\d+\$)?@/g)?.sort();
  }

  it.each(SUPPORTED_LANGUAGES)("%s preserves Watch arguments", (code) => {
    expect(formats.length).toBeGreaterThan(0);
    for (const [, field] of formats) {
      const expected = argumentsFor("en", field);
      expect(expected, field).toBeDefined();
      expect(argumentsFor(code, field), field).toEqual(expected);
    }
  });

  it.each(
    SUPPORTED_LANGUAGES.flatMap((code) =>
      Object.entries(WATCH_FIELDS).map(([field, key]) => [code, field, key]),
    ),
  )("%s %s copies %s verbatim", (code, field, key) => {
    const table = byLanguage.get(code);
    expect(table, `no Swift table for ${code}`).toBeDefined();
    const expected = swiftFormat(catalogValue(code, key));
    expect(typeof expected, `${code}.json has no ${key}`).toBe("string");
    expect(swiftValue(table ?? "", field)).toBe(expected);
  });
});
