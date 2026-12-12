import { describe, expect, it } from "vitest";
import {
  agendaStatus,
  buildAgendaRows,
  describeAgendaGap,
  splitMinutes,
} from "./agenda-gaps";

const TZ = "America/New_York";

function at(hour: number, minute = 0, day = 19): string {
  return new Date(Date.UTC(2026, 8, day, hour + 4, minute, 0)).toISOString();
}

function entry(id: string, start: string, end: string | null) {
  return { id, startTime: start, endTime: end };
}

describe("describeAgendaGap", () => {
  it("measures a short break", () => {
    expect(
      describeAgendaGap(
        entry("a", at(14), at(15)),
        entry("b", at(15, 45), at(16)),
      ),
    ).toEqual({ kind: "free", minutes: 45 });
  });

  it("measures the full break across the hour boundary", () => {
    expect(
      describeAgendaGap(
        entry("a", at(14), at(15)),
        entry("b", at(16, 15), at(17)),
      ),
    ).toEqual({ kind: "free", minutes: 75 });
  });

  it("recognises back-to-back events", () => {
    expect(
      describeAgendaGap(entry("a", at(14), at(15)), entry("b", at(15), at(16))),
    ).toEqual({ kind: "backToBack" });
  });

  it("reports the overlap as the intersection, not the offset", () => {
    // 2:00–3:30 then 2:15–3:15: the second one is wholly inside the first.
    expect(
      describeAgendaGap(
        entry("a", at(14), at(15, 30)),
        entry("b", at(14, 15), at(15, 15)),
      ),
    ).toEqual({ kind: "overlap", minutes: 60 });
  });

  it("gives an overlapping event with no end an hour", () => {
    expect(
      describeAgendaGap(
        entry("a", at(14), at(15)),
        entry("b", at(14, 30), null),
      ),
    ).toEqual({ kind: "overlap", minutes: 30 });
  });

  it("draws nothing after an event whose end is unknown", () => {
    expect(
      describeAgendaGap(entry("a", at(14), null), entry("b", at(16), at(17))),
    ).toBeNull();
  });

  it("draws nothing for an inverted range", () => {
    expect(
      describeAgendaGap(entry("a", at(15), at(14)), entry("b", at(16), at(17))),
    ).toBeNull();
  });
});

describe("splitMinutes", () => {
  it("splits into hours and minutes", () => {
    expect(splitMinutes(75)).toEqual({ hours: 1, minutes: 15 });
    expect(splitMinutes(120)).toEqual({ hours: 2, minutes: 0 });
    expect(splitMinutes(-5)).toEqual({ hours: 0, minutes: 0 });
  });
});

describe("agendaStatus", () => {
  const today = "2026-09-19";

  it("uses half-open intervals", () => {
    const panel = entry("a", at(14), at(15));
    expect(agendaStatus(panel, Date.parse(at(13, 59)), TZ, today)).toBe(
      "upcoming",
    );
    expect(agendaStatus(panel, Date.parse(at(14)), TZ, today)).toBe("now");
    expect(agendaStatus(panel, Date.parse(at(14, 59)), TZ, today)).toBe("now");
    expect(agendaStatus(panel, Date.parse(at(15)), TZ, today)).toBe(
      "endedToday",
    );
  });

  it("separates earlier today from another day", () => {
    const yesterday = entry("y", at(14, 0, 18), at(15, 0, 18));
    expect(agendaStatus(yesterday, Date.parse(at(12)), TZ, today)).toBe(
      "ended",
    );
  });

  it("keeps an event with no end alive for an hour", () => {
    const open = entry("o", at(14), null);
    expect(agendaStatus(open, Date.parse(at(14, 59)), TZ, today)).toBe("now");
    expect(agendaStatus(open, Date.parse(at(15)), TZ, today)).toBe(
      "endedToday",
    );
  });
});

describe("buildAgendaRows", () => {
  const options = {
    nowMs: Date.parse(at(14, 18)),
    timeZone: TZ,
    todayKey: "2026-09-19",
  };

  it("interleaves gap rows with stable ids", () => {
    const rows = buildAgendaRows(
      [
        entry("makers", at(11), at(12)),
        entry("photo", at(14), at(15)),
        entry("draw", at(14, 35), at(15, 30)),
        entry("story", at(16), at(17)),
      ],
      options,
    );
    expect(rows.map((row) => row.id)).toEqual([
      "makers",
      "gap:makers:photo",
      "photo",
      "gap:photo:draw",
      "draw",
      "gap:draw:story",
      "story",
    ]);
    expect(rows[1]).toMatchObject({
      gap: { kind: "free", minutes: 120 },
    });
    expect(rows[3]).toMatchObject({ gap: { kind: "overlap", minutes: 25 } });
    expect(rows[0]).toMatchObject({ status: "endedToday" });
    expect(rows[2]).toMatchObject({ status: "now" });
  });

  it("measures overlaps and breaks from the last end of a nested block", () => {
    const rows = buildAgendaRows(
      [
        entry("long", at(13), at(16)),
        entry("first", at(14), at(14, 30)),
        entry("second", at(15), at(15, 30)),
        entry("next", at(16, 20), at(17)),
      ],
      { ...options, titleOf: (row) => row.id },
    );
    expect(rows[1]).toEqual({
      kind: "gap",
      id: "gap:long:first",
      gap: { kind: "overlap", minutes: 30 },
    });
    expect(rows[3]).toMatchObject({
      id: "gap:first:second",
      gap: { kind: "overlap", minutes: 30, conflictingTitle: "long" },
    });
    expect(rows[5]).toEqual({
      kind: "gap",
      id: "gap:second:next",
      gap: { kind: "free", minutes: 20 },
    });
  });

  it("keeps a direct overlap compact even inside a longer event", () => {
    const rows = buildAgendaRows(
      [
        entry("long", at(13), at(16)),
        entry("first", at(14), at(14, 45)),
        entry("second", at(14, 30), at(14, 45)),
      ],
      { ...options, titleOf: (row) => row.id },
    );
    expect(rows[3]).toEqual({
      kind: "gap",
      id: "gap:first:second",
      gap: { kind: "overlap", minutes: 15 },
    });
  });

  it("recognises a back-to-back start at the end of an extended overlap", () => {
    const rows = buildAgendaRows(
      [
        entry("first", at(13), at(14, 30)),
        entry("long", at(14), at(16)),
        entry("short", at(15), at(15, 30)),
        entry("next", at(16), at(17)),
      ],
      options,
    );
    expect(rows[5]).toMatchObject({ gap: { kind: "backToBack" } });
  });

  it.each(["cancelled", "removed"])(
    "keeps a %s row without measuring against its end",
    (status) => {
      const rows = buildAgendaRows(
        [
          { ...entry("long", at(13), at(16)), status: null },
          { ...entry("gone", at(14), at(17)), status },
          { ...entry("short", at(15), at(15, 30)), status: null },
          { ...entry("next", at(16, 20), at(17)), status: null },
        ],
        {
          ...options,
          measurable: (row) => !row.status,
        },
      );
      expect(rows.map((row) => row.id)).toEqual([
        "long",
        "gone",
        "short",
        "gap:short:next",
        "next",
      ]);
      expect(rows[3]).toMatchObject({ gap: { kind: "free", minutes: 20 } });
    },
  );

  it("skips the gap between entries at different conventions", () => {
    const rows = buildAgendaRows(
      [
        { ...entry("a", at(14), at(15)), conventionId: "x" },
        { ...entry("b", at(16), at(17)), conventionId: "y" },
      ],
      options,
    );
    expect(rows.map((row) => row.kind)).toEqual(["agenda", "agenda"]);
  });

  it("keeps separate end times when schedules from two conventions interleave", () => {
    const rows = buildAgendaRows(
      [
        { ...entry("long", at(13), at(16)), conventionId: "x" },
        { ...entry("a", at(14), at(14, 20)), conventionId: "y" },
        { ...entry("b", at(14, 30), at(15)), conventionId: "y" },
        { ...entry("short", at(15), at(15, 20)), conventionId: "x" },
        { ...entry("next", at(15, 30), at(16)), conventionId: "x" },
      ],
      options,
    );
    expect(rows.filter((row) => row.kind === "gap")).toEqual([
      {
        kind: "gap",
        id: "gap:a:b",
        gap: { kind: "free", minutes: 10 },
      },
      {
        kind: "gap",
        id: "gap:short:next",
        gap: { kind: "overlap", minutes: 30 },
      },
    ]);
  });
});
