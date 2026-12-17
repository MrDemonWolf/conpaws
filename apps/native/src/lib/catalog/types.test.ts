import { describe, expect, it } from "vitest";
import {
  isCatalogEdition,
  isCatalogEditionResponse,
  isCatalogListResponse,
  isCatalogScheduleResponse,
} from "./types";

const session = {
  id: "panel-1",
  title: "Opening panel",
  description: "",
  room: "Main Hall",
  startsAt: "2026-10-20T10:00",
  endsAt: "2026-10-20T11:00",
  status: "scheduled",
};

const edition = {
  id: "edition-1",
  slug: "sample-con",
  name: "Sample Con",
  acronym: "SC",
  city: "Sample Harbor",
  region: "Sample Region",
  country: "Sample Country",
  startsOn: "2026-10-20",
  endsOn: "2026-10-22",
  timezone: "America/New_York",
  venue: "Sample Hall",
  availability: "unknown",
  scheduleStatus: "complete",
  revision: 1,
  sessionCount: 1,
  sessions: [session],
};

describe("catalog response guards", () => {
  it("accepts public list, edition, and schedule shapes", () => {
    expect(isCatalogEdition(edition)).toBe(true);
    expect(isCatalogEdition({ ...edition, providedBy: "organizer" })).toBe(
      true,
    );
    expect(isCatalogEdition({ ...edition, providedBy: "invalid" })).toBe(true);
    expect(isCatalogListResponse({ version: 1, conventions: [edition] })).toBe(
      true,
    );
    const { sessionCount: _sessionCount, ...detail } = edition;
    expect(isCatalogEditionResponse({ version: 1, convention: detail })).toBe(
      true,
    );
    expect(
      isCatalogEditionResponse({ version: 1, conventions: [edition] }),
    ).toBe(false);
    expect(
      isCatalogScheduleResponse({
        version: 1,
        conventionId: edition.id,
        slug: edition.slug,
        revision: edition.revision,
        timezone: edition.timezone,
        status: edition.scheduleStatus,
        sessions: edition.sessions,
      }),
    ).toBe(true);
  });

  it.each([
    { ...edition, revision: 0 },
    { ...edition, startsOn: "2026-02-30" },
    { ...edition, timezone: "Mars/Olympus_Mons" },
    { ...edition, sessionCount: -1 },
  ])("rejects malformed edition data", (value) => {
    expect(isCatalogEdition(value)).toBe(false);
  });

  it("accepts slim and legacy entries while validating legacy session data", () => {
    const { sessions, ...slim } = edition;
    expect(isCatalogEdition(slim)).toBe(true);
    expect(isCatalogEdition({ ...edition, sessionCount: undefined })).toBe(
      true,
    );
    expect(
      isCatalogEdition({
        ...edition,
        sessionCount: undefined,
        sessions: [{ ...session, startsAt: "bad" }],
      }),
    ).toBe(false);
    expect(
      isCatalogEdition({
        ...edition,
        sessionCount: undefined,
        sessions: [{ ...session, startsAt: "2026-03-08T02:30" }],
      }),
    ).toBe(false);
    for (const sessionCount of [1.5, "3", null])
      expect(isCatalogEdition({ ...slim, sessionCount })).toBe(false);
  });

  it("rejects malformed list and schedule envelopes", () => {
    expect(isCatalogListResponse({ version: 2, conventions: [] })).toBe(false);
    expect(isCatalogListResponse({ version: 1, conventions: [null] })).toBe(
      true,
    );
    expect(
      isCatalogScheduleResponse({
        version: 1,
        conventionId: "id",
        slug: "slug",
        revision: 1,
        timezone: "America/New_York",
        status: "partial",
        sessions: [{ ...session, endsAt: "2026-13-20T11:00" }],
      }),
    ).toBe(false);
  });
});
