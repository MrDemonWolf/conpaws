import { describe, expect, it } from "vitest";
import {
  conventionInputSchema,
  getPublicationIssues,
  getSnapshotChanges,
  orgMemberInputSchema,
  samePublishedRevision,
  scheduleEventInputSchema,
  todayInTimezone,
  toPublicConvention,
} from "./catalog";
import { isOrgRole } from "./org-roles";

it("uses the convention day for publication and UTC for an unknown zone", () => {
  const date = new Date("2027-01-01T01:45:00Z");
  expect(todayInTimezone("America/Chicago", date)).toBe("2026-12-31");
  expect(todayInTimezone("Asia/Kathmandu", date)).toBe("2027-01-01");
  expect(todayInTimezone("Not/AZone", date)).toBe("2027-01-01");
});

it.each([
  ["org_owner", true],
  ["org_editor", true],
  ["owner", false],
  ["editor", false],
  ["member", false],
  ["org_admin", false],
  ["ORG_OWNER", false],
  ["org_editor ", false],
  ["", false],
] as const)("org invites and role changes agree on %j", (orgRole, allowed) => {
  const invite = orgMemberInputSchema.safeParse({
    email: "partner@example.test",
    orgRole,
  });
  expect(invite.success).toBe(allowed);
  expect(isOrgRole(orgRole)).toBe(allowed);
});

const validConvention = {
  name: "Furry Convention",
  acronym: "FC",
  slug: "furry-convention",
  city: "Seattle",
  region: "WA",
  country: "United States",
  startsOn: "2027-02-26",
  endsOn: "2027-02-28",
  timezone: "America/Los_Angeles",
  venue: "Convention Center",
  officialUrl: "https://example.org",
  availability: "unknown" as const,
  scheduleStatus: "not-released" as const,
};

describe("convention catalog validation", () => {
  it("blocks publication if a stored convention has an unknown time zone", () => {
    const convention = conventionInputSchema.parse({
      ...validConvention,
      sourceVerifiedAt: "2026-11-01",
    });
    expect(
      getPublicationIssues({
        convention: { ...convention, timezone: "Not/AZone" },
        sessions: [],
        today: "2026-11-02",
      }),
    ).toContain("Choose a valid IANA time zone.");
  });

  it("accepts valid convention details and rejects impossible dates or insecure links", () => {
    expect(conventionInputSchema.safeParse(validConvention).success).toBe(true);
    expect(
      conventionInputSchema.safeParse({
        ...validConvention,
        startsOn: "2027-02-30",
      }).success,
    ).toBe(false);
    expect(
      conventionInputSchema.safeParse({
        ...validConvention,
        officialUrl: "http://example.org",
      }).success,
    ).toBe(false);
  });

  it("treats a malformed organizer website as a field error", () => {
    const result = conventionInputSchema.safeParse({
      ...validConvention,
      officialUrl: "not a URL",
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["officialUrl"],
    ]);
  });

  it.each([
    ["2028-02-29T10:00", true],
    ["2027-02-29T10:00", false],
    ["2028-02-29T10:00Z", false],
    ["2028-02-29T10:00+02:00", false],
    ["2028-02-29T10:00:00", false],
    ["2028-02-29T24:00", false],
  ])(
    "accepts only valid local minutes for session starts: %s",
    (startsAt, valid) => {
      expect(
        scheduleEventInputSchema.safeParse({
          title: "Opening ceremony",
          startsAt,
          endsAt: "2028-03-01T11:00",
        }).success,
      ).toBe(valid);
    },
  );

  it("rejects malformed local schedule date-times and reversed sessions", () => {
    expect(
      scheduleEventInputSchema.safeParse({
        title: "Opening ceremony",
        description: "",
        room: "Main hall",
        startsAt: "2027-02-30T10:00",
        endsAt: "2027-02-30T11:00",
        status: "scheduled",
      }).success,
    ).toBe(false);
    expect(
      scheduleEventInputSchema.safeParse({
        title: "Opening ceremony",
        startsAt: "2027-02-26T11:00",
        endsAt: "2027-02-26T10:00",
      }).success,
    ).toBe(false);
  });

  it("keeps organizer-only fields out of the attendee snapshot", () => {
    const convention = {
      ...validConvention,
      id: "convention-id",
      venue: "Convention Center",
      createdBy: "private@example.org",
      officialUrl: "https://organizer.example.org/private",
    };
    const snapshot = toPublicConvention({
      convention,
      revision: 1,
      sessions: [],
    });

    expect(snapshot).toHaveProperty(
      "officialUrl",
      "https://organizer.example.org/private",
    );
    expect(snapshot).toHaveProperty("providedBy", "conpaws_staff");
    expect(snapshot).not.toHaveProperty("createdBy");
    expect(JSON.stringify(snapshot)).not.toContain("private@example.org");
  });

  it("blocks publication until source provenance and schedule status agree", () => {
    const convention = conventionInputSchema.parse({
      ...validConvention,
      sourceVerifiedAt: "",
    });
    expect(
      getPublicationIssues({ convention, sessions: [], today: "2026-10-04" }),
    ).toContain("Record the date you checked the organizer source.");

    const checked = conventionInputSchema.parse({
      ...validConvention,
      sourceVerifiedAt: "2026-10-04",
      scheduleStatus: "partial",
    });
    expect(
      getPublicationIssues({
        convention: checked,
        sessions: [],
        today: "2026-10-04",
      }),
    ).toContain("Add at least one session or mark the schedule not released.");
  });

  it("shows attendee-visible convention and session changes before publishing", () => {
    const previous = {
      id: "convention-id",
      slug: "furry-convention",
      name: "Furry Convention",
      acronym: "FC",
      city: "Seattle",
      region: "WA",
      country: "United States",
      startsOn: "2027-02-26",
      endsOn: "2027-02-28",
      timezone: "America/Los_Angeles",
      venue: "Convention Center",
      availability: "unknown" as const,
      scheduleStatus: "not-released" as const,
      revision: 1,
      sessions: [],
    };
    const next = {
      ...previous,
      availability: "open" as const,
      revision: 2,
      sessions: [
        {
          id: "welcome",
          title: "Opening ceremony",
          description: "",
          room: "Main hall",
          startsAt: "2027-02-26T10:00",
          endsAt: "2027-02-26T11:00",
          status: "scheduled" as const,
        },
      ],
    };
    expect(getSnapshotChanges(previous, next)).toEqual([
      "Registration: unknown → open",
      "Added session: Opening ceremony (2027-02-26T10:00–2027-02-26T11:00 · Main hall).",
    ]);
  });

  it("treats missing legacy attribution fields as the same published revision", () => {
    const previous = JSON.stringify({ id: "a", revision: 1 });
    const next = JSON.stringify({
      id: "a",
      revision: 1,
      officialUrl: "https://example.test/",
      providedBy: "conpaws_staff",
    });
    expect(
      samePublishedRevision({
        snapshotJson: previous,
        nextSnapshotJson: next,
        sourceUrl: "https://example.test/",
        nextSourceUrl: "https://example.test/",
        sourceVerifiedAt: "",
        nextSourceVerifiedAt: null,
      }),
    ).toBe(true);
  });

  it("treats an organizer source correction as a publishable change", () => {
    const snapshot = toPublicConvention({
      convention: {
        id: "a",
        slug: "pawcon",
        name: "Paw Con",
        acronym: "",
        city: "Austin",
        region: "",
        country: "US",
        startsOn: "2030-10-12",
        endsOn: "2030-10-14",
        timezone: "America/Chicago",
        venue: "",
        availability: "unknown",
        scheduleStatus: "not-released",
      },
      revision: 1,
      sessions: [],
    });
    const snapshotJson = JSON.stringify(snapshot);
    expect(
      samePublishedRevision({
        snapshotJson,
        sourceUrl: "https://example.com",
        sourceVerifiedAt: "2020-01-01",
        nextSnapshotJson: snapshotJson,
        nextSourceUrl: "https://organizer.example",
        nextSourceVerifiedAt: "2020-01-01",
      }),
    ).toBe(false);
    expect(
      getSnapshotChanges(snapshot, snapshot, {
        previousSourceUrl: "https://example.com",
        previousSourceVerifiedAt: "2020-01-01",
        sourceUrl: "https://organizer.example",
        sourceVerifiedAt: "2026-12-01",
      }),
    ).toEqual([
      "Organizer source: https://example.com → https://organizer.example",
      "Source check: 2020-01-01 → 2026-12-01",
    ]);
  });

  it.each([
    ["America/New_York", "2026-03-08", "02:15", "03:15", false],
    ["America/New_York", "2026-03-08", "01:15", "02:15", false],
    ["America/New_York", "2026-03-08", "01:15", "03:15", true],
    ["America/New_York", "2026-11-01", "01:15", "01:45", true],
    ["Australia/Lord_Howe", "2026-10-04", "02:15", "03:15", false],
    ["Australia/Lord_Howe", "2026-10-04", "02:30", "03:15", true],
    ["Asia/Kathmandu", "2026-03-08", "02:15", "03:15", true],
    ["Pacific/Apia", "2011-12-30", "10:00", "11:00", false],
  ])(
    "checks both publication times in %s on %s (%s–%s)",
    (timezone, day, startsAt, endsAt, valid) => {
      const convention = conventionInputSchema.parse({
        ...validConvention,
        startsOn: day,
        endsOn: day,
        timezone,
        sourceVerifiedAt: day,
        scheduleStatus: "complete",
      });
      const session = scheduleEventInputSchema.parse({
        title: "Opening ceremony",
        startsAt: `${day}T${startsAt}`,
        endsAt: `${day}T${endsAt}`,
      });
      const issues = getPublicationIssues({
        convention,
        sessions: [session],
        today: day,
      });
      expect(issues.length === 0).toBe(valid);
      if (!valid) expect(issues[0]).toContain("Opening ceremony");
    },
  );
});
