import { z } from "zod";
import { adminEmailAddress } from "./admin-email-address";

const isoDate = z.iso.date({
  error: "Enter a real date in YYYY-MM-DD format.",
});
// Convention sessions use wall-clock minutes. Zod's local mode also accepts UTC.
const localMinute = z.iso
  .datetime({
    local: true,
    precision: -1,
    error: "Enter a valid local date and time.",
  })
  .refine((value) => !value.endsWith("Z"), "Use the convention's local time.");

const slug = z
  .string()
  .trim()
  .min(2)
  .max(96)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Use lowercase words separated by hyphens.",
  );

const timezone = z
  .string()
  .min(1)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Choose a valid IANA time zone.");

const httpsUrl = z.url({
  protocol: /^https$/,
  error: "Use an HTTPS organizer website.",
});

export const availabilityOptions = [
  "unknown",
  "not-open",
  "open",
  "waitlist",
  "sold-out",
  "closed",
] as const;
export const scheduleStatusOptions = [
  "not-released",
  "partial",
  "complete",
] as const;
export const availabilityLabels = {
  unknown: "Not confirmed",
  "not-open": "Registration not open",
  open: "Registration open",
  waitlist: "Waitlist",
  "sold-out": "Sold out",
  closed: "Registration closed",
} satisfies Record<(typeof availabilityOptions)[number], string>;
export const scheduleStatusLabels = {
  "not-released": "Schedule not released",
  partial: "Partial schedule",
  complete: "Full schedule",
} satisfies Record<(typeof scheduleStatusOptions)[number], string>;

export const conventionInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    acronym: z.string().trim().max(16).default(""),
    slug,
    city: z.string().trim().min(1).max(80),
    region: z.string().trim().max(80).default(""),
    country: z.string().trim().min(2).max(80),
    startsOn: isoDate,
    endsOn: isoDate,
    timezone,
    venue: z.string().trim().max(160).default(""),
    officialUrl: httpsUrl,
    availability: z.enum(availabilityOptions).default("unknown"),
    scheduleStatus: z.enum(scheduleStatusOptions).default("not-released"),
    sourceVerifiedAt: z.preprocess(
      (value) => (value === "" || value == null ? null : value),
      isoDate.nullable(),
    ),
  })
  .refine((value) => value.endsOn >= value.startsOn, {
    path: ["endsOn"],
    message: "The end date must be on or after the start date.",
  });

export const scheduleEventInputSchema = z
  .object({
    title: z.string().trim().min(2).max(140),
    description: z.string().trim().max(1000).default(""),
    room: z.string().trim().max(100).default(""),
    startsAt: localMinute,
    endsAt: localMinute,
    status: z.enum(["scheduled", "cancelled"]).default("scheduled"),
  })
  .refine((value) => value.endsAt > value.startsAt, {
    path: ["endsAt"],
    message: "The end time must be after the start time.",
  });

export const memberInputSchema = z.object({
  email: adminEmailAddress,
  role: z.enum(["owner", "editor"]),
});

/** An org team invite. Only org roles: platform roles are never granted here. */
export const orgMemberInputSchema = z.object({
  email: adminEmailAddress,
  orgRole: z.enum(["org_owner", "org_editor"]),
});

/** Shown to partners and in emails, so one plain line of text. */
export const organizationNameSchema = z
  .string()
  .trim()
  .normalize("NFC")
  .min(2)
  .max(80)
  .regex(/^[^\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]*$/u);

export function isUniqueConstraintError(error: unknown) {
  return (
    error instanceof Error && /UNIQUE constraint failed/i.test(error.message)
  );
}

export type ConventionInput = z.infer<typeof conventionInputSchema>;
export type ScheduleEventInput = z.infer<typeof scheduleEventInputSchema>;
export type MemberInput = z.infer<typeof memberInputSchema>;

export function todayInTimezone(timezone: string, date = new Date()) {
  let effectiveTimezone = timezone;
  try {
    new Intl.DateTimeFormat("en", { timeZone: effectiveTimezone });
  } catch {
    effectiveTimezone = "UTC";
  }
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: effectiveTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export interface PublicScheduleEvent {
  id: string;
  title: string;
  description: string;
  room: string;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "cancelled";
}

export interface PublicConvention {
  id: string;
  slug: string;
  name: string;
  acronym: string;
  city: string;
  region: string;
  country: string;
  startsOn: string;
  endsOn: string;
  timezone: string;
  venue: string;
  officialUrl?: string;
  providedBy?: "conpaws_staff" | "organizer";
  availability: (typeof availabilityOptions)[number];
  scheduleStatus: (typeof scheduleStatusOptions)[number];
  revision: number;
  sessions: PublicScheduleEvent[];
}

export const publicConventionSchema = z.object({
  id: z.string().min(1),
  slug,
  name: z.string().min(2).max(120),
  acronym: z.string().max(16),
  city: z.string().min(1).max(80),
  region: z.string().max(80),
  country: z.string().min(2).max(80),
  startsOn: isoDate,
  endsOn: isoDate,
  timezone,
  venue: z.string().max(160),
  officialUrl: z.string().url().optional().default(""),
  providedBy: z.enum(["conpaws_staff", "organizer"]).default("conpaws_staff"),
  availability: z.enum(availabilityOptions),
  scheduleStatus: z.enum(scheduleStatusOptions),
  revision: z.number().int().positive(),
  sessions: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(2).max(140),
      description: z.string().max(1000),
      room: z.string().max(100),
      startsAt: localMinute,
      endsAt: localMinute,
      status: z.enum(["scheduled", "cancelled"]),
    }),
  ),
});

export function toPublicConvention(input: {
  convention: {
    id: string;
    slug: string;
    name: string;
    acronym: string;
    city: string;
    region: string;
    country: string;
    startsOn: string;
    endsOn: string;
    timezone: string;
    venue: string;
    officialUrl?: string;
    listingSource?: "conpaws_staff" | "organizer";
    availability: (typeof availabilityOptions)[number];
    scheduleStatus: (typeof scheduleStatusOptions)[number];
  };
  revision: number;
  sessions: Array<{
    id: string;
    title: string;
    description: string;
    room: string;
    startsAt: string;
    endsAt: string;
    status: "scheduled" | "cancelled";
  }>;
}): PublicConvention {
  return {
    id: input.convention.id,
    slug: input.convention.slug,
    name: input.convention.name,
    acronym: input.convention.acronym,
    city: input.convention.city,
    region: input.convention.region,
    country: input.convention.country,
    startsOn: input.convention.startsOn,
    endsOn: input.convention.endsOn,
    timezone: input.convention.timezone,
    venue: input.convention.venue,
    officialUrl: input.convention.officialUrl ?? "",
    providedBy: input.convention.listingSource ?? "conpaws_staff",
    availability: input.convention.availability,
    scheduleStatus: input.convention.scheduleStatus,
    revision: input.revision,
    sessions: input.sessions.map((session) => ({
      id: session.id,
      title: session.title,
      description: session.description,
      room: session.room,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      status: session.status,
    })),
  };
}

export function getPublicationIssues(input: {
  convention: ConventionInput & { sourceVerifiedAt: string | null };
  sessions: ScheduleEventInput[];
  today: string;
}) {
  const issues: string[] = [];
  if (!input.convention.sourceVerifiedAt) {
    issues.push("Record the date you checked the organizer source.");
  } else if (input.convention.sourceVerifiedAt > input.today) {
    issues.push("The source check date cannot be in the future.");
  }
  if (
    input.convention.scheduleStatus === "not-released" &&
    input.sessions.length > 0
  ) {
    issues.push("Choose partial or complete when publishing sessions.");
  }
  if (
    input.convention.scheduleStatus !== "not-released" &&
    input.sessions.length === 0
  ) {
    issues.push("Add at least one session or mark the schedule not released.");
  }
  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone: input.convention.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (const session of input.sessions) {
    if (
      !isValidZonedDateTime(session.startsAt, clock) ||
      !isValidZonedDateTime(session.endsAt, clock)
    ) {
      issues.push(
        `“${session.title}” has a time that does not exist in ${input.convention.timezone}. Check the start and end times.`,
      );
    }
    const startsOn = session.startsAt.slice(0, 10);
    const endsOn = session.endsAt.slice(0, 10);
    if (
      startsOn < input.convention.startsOn ||
      startsOn > input.convention.endsOn ||
      endsOn > input.convention.endsOn
    ) {
      issues.push(`“${session.title}” falls outside the convention dates.`);
    }
  }
  return issues;
}

/** Public snapshot plus the organizer source stored beside it. */
export function samePublishedRevision(input: {
  snapshotJson: string;
  sourceUrl: string;
  sourceVerifiedAt: string;
  nextSnapshotJson: string;
  nextSourceUrl: string;
  nextSourceVerifiedAt: string | null;
}) {
  let sameSnapshot = input.snapshotJson === input.nextSnapshotJson;
  if (!sameSnapshot) {
    try {
      const previous = JSON.parse(input.snapshotJson) as Record<
        string,
        unknown
      >;
      const next = JSON.parse(input.nextSnapshotJson) as Record<
        string,
        unknown
      >;
      if (
        previous.providedBy === undefined &&
        next.providedBy === "conpaws_staff"
      )
        delete next.providedBy;
      if (
        previous.officialUrl === undefined &&
        next.officialUrl === input.sourceUrl
      )
        delete next.officialUrl;
      sameSnapshot = input.snapshotJson === JSON.stringify(next);
    } catch {
      return false;
    }
  }
  return (
    sameSnapshot &&
    input.sourceUrl === input.nextSourceUrl &&
    input.sourceVerifiedAt === (input.nextSourceVerifiedAt ?? "")
  );
}

/** The public label for each listing source, as attendees see it. */
export const providedByLabels = {
  conpaws_staff: "Provided by ConPaws staff",
  organizer: "Listed by the convention",
} as const;

export function getSnapshotChanges(
  previous: PublicConvention | null,
  next: PublicConvention,
  provenance?: {
    previousSourceUrl: string;
    previousSourceVerifiedAt: string;
    sourceUrl: string;
    sourceVerifiedAt: string | null;
  },
) {
  if (!previous) {
    return [
      `First publication: ${next.name}, ${next.city}, ${next.country}.`,
      `${next.sessions.length} session(s); schedule ${next.scheduleStatus.replaceAll("-", " ")}.`,
      `Registration: ${next.availability.replaceAll("-", " ")}.`,
    ];
  }

  const changes: string[] = [];
  const fields: Array<[keyof PublicConvention, string]> = [
    ["slug", "Public URL"],
    ["name", "Name"],
    ["acronym", "Short name"],
    ["city", "City"],
    ["region", "Region"],
    ["country", "Country"],
    ["startsOn", "Start date"],
    ["endsOn", "End date"],
    ["timezone", "Time zone"],
    ["venue", "Venue"],
    ["availability", "Registration"],
    ["scheduleStatus", "Schedule status"],
  ];
  for (const [key, label] of fields) {
    const before = String(previous[key]);
    const after = String(next[key]);
    if (before !== after) {
      changes.push(`${label}: ${before || "—"} → ${after || "—"}`);
    }
  }
  // Set by the org hand-over (#160). A published revision keeps its label;
  // attendees see the new one from the next publish.
  const providedBefore = previous.providedBy ?? "conpaws_staff";
  const providedAfter = next.providedBy ?? "conpaws_staff";
  if (providedBefore !== providedAfter) {
    changes.push(
      `Public label: ${providedByLabels[providedBefore]} → ${providedByLabels[providedAfter]}`,
    );
  }

  const beforeSessions = new Map(
    previous.sessions.map((item) => [item.id, item]),
  );
  const afterSessions = new Map(next.sessions.map((item) => [item.id, item]));
  for (const [id, item] of afterSessions) {
    const before = beforeSessions.get(id);
    if (!before) {
      changes.push(
        `Added session: ${item.title} (${item.startsAt}–${item.endsAt}${item.room ? ` · ${item.room}` : ""}).`,
      );
    } else {
      const sessionFields: Array<[keyof PublicScheduleEvent, string]> = [
        ["title", "Title"],
        ["description", "Description"],
        ["room", "Room"],
        ["startsAt", "Starts"],
        ["endsAt", "Ends"],
        ["status", "Status"],
      ];
      for (const [key, label] of sessionFields) {
        if (before[key] !== item[key]) {
          changes.push(
            `Session “${before.title}” ${label.toLowerCase()}: ${before[key] || "—"} → ${item[key] || "—"}`,
          );
        }
      }
    }
  }
  for (const [id, item] of beforeSessions) {
    if (!afterSessions.has(id)) changes.push(`Removed session: ${item.title}.`);
  }
  if (provenance && provenance.previousSourceUrl !== provenance.sourceUrl) {
    changes.push(
      `Organizer source: ${provenance.previousSourceUrl || "—"} → ${provenance.sourceUrl || "—"}`,
    );
  }
  const nextVerified = provenance?.sourceVerifiedAt ?? "";
  if (provenance && provenance.previousSourceVerifiedAt !== nextVerified) {
    changes.push(
      `Source check: ${provenance.previousSourceVerifiedAt || "—"} → ${nextVerified || "—"}`,
    );
  }
  return changes.length ? changes : ["No attendee-visible changes."];
}

export function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function isValidZonedDateTime(value: string, clock: Intl.DateTimeFormat) {
  if (!localMinute.safeParse(value).success) return false;
  const wallTime = Date.parse(`${value}:00.000Z`);
  const wallClockAt = (instant: number) => {
    const parts = Object.fromEntries(
      clock.formatToParts(instant).map((part) => [part.type, part.value]),
    );
    return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  // Try offsets on both sides of a clock change; repeated times are valid, skipped times are not.
  return [-86_400_000, 0, 86_400_000].some((dayOffset) => {
    const sample = wallTime + dayOffset;
    const zoneOffset = Date.parse(`${wallClockAt(sample)}:00.000Z`) - sample;
    return wallClockAt(wallTime - zoneOffset) === value;
  });
}
