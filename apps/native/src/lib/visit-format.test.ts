import "@formatjs/intl-getcanonicallocales/polyfill.js";
import "@formatjs/intl-locale/polyfill.js";
import "@formatjs/intl-datetimeformat/polyfill.js";
import "@formatjs/intl-datetimeformat/locale-data/en.js";
import "@formatjs/intl-datetimeformat/locale-data/ja.js";
import "@formatjs/intl-datetimeformat/add-all-tz.js";
import { describe, expect, it } from "vitest";
import {
  formatVisitClock,
  formatVisitEnd,
  openingHoursFormatter,
} from "./visit-format";

const NOON = new Date("2026-07-04T17:30:00.000Z");
const MIDNIGHT = new Date("2026-07-04T05:30:00.000Z");

describe("openingHoursFormatter", () => {
  it("counts Japanese midday and midnight as 12 on a 12-hour clock", () => {
    const formatter = openingHoursFormatter("ja", "America/Chicago", true);
    expect(formatter.format(NOON)).toContain("12:30");
    expect(formatter.format(NOON)).not.toContain("0:30");
    expect(formatter.format(MIDNIGHT)).toContain("12:30");
    expect(formatter.format(MIDNIGHT)).not.toContain("0:30");
  });

  it("keeps a 24-hour clock on the 0-23 cycle", () => {
    const formatter = openingHoursFormatter("ja", "America/Chicago", false);
    expect(formatter.format(NOON)).toContain("12:30");
    expect(formatter.format(MIDNIGHT)).not.toContain("12:30");
  });

  it("reuses one opening-hours formatter for the same locale, zone, and clock", () => {
    const formatter = openingHoursFormatter("ja", "America/Chicago", true);
    expect(openingHoursFormatter("ja", "America/Chicago", true)).toBe(
      formatter,
    );
    expect(openingHoursFormatter("ja", "America/Chicago", false)).not.toBe(
      formatter,
    );
  });

  it("counts noon as 12 on the same clock the schedule row shows", () => {
    const opening = openingHoursFormatter("ja", "America/Chicago", true).format(
      NOON,
    );
    const row = formatVisitClock(
      NOON.toISOString(),
      "America/Chicago",
      "ja",
      true,
    );
    expect(opening).toContain("12:30");
    expect(row).toContain("12:30");
    expect(row).not.toMatch(/(^|[^\d])0:30/);
  });

  it("pads the row clock the way a 24-hour schedule row does", () => {
    expect(
      formatVisitClock(MIDNIGHT.toISOString(), "America/Chicago", "ja", false),
    ).toBe("00:30");
    expect(
      formatVisitEnd(
        "2026-09-05T04:30:00Z",
        "2026-09-05T06:00:00Z",
        "America/Chicago",
        "en",
        false,
      ),
    ).toBe("Sat 01:00");
  });
});
