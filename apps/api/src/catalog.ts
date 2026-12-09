import { z } from "zod";
import type { Bindings } from "./bindings";

/**
 * Read-only access to the published catalog.
 *
 * This is the only module that may touch `CATALOG_DB`. The binding has write
 * access (D1 has no row-level security), so the read-only boundary is the
 * code in this file: snapshot reads keyed on the convention's current
 * published revision, and nothing else. `catalog.binding.test.ts` fails the
 * build if the binding name shows up anywhere else under src/.
 */

const availability = z.enum([
  "unknown",
  "not-open",
  "open",
  "waitlist",
  "sold-out",
  "closed",
]);
const scheduleStatus = z.enum(["not-released", "partial", "complete"]);

function isRealDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format();
    return true;
  } catch {
    return false;
  }
}

/** A wall clock counts only when that minute exists in the convention's zone. */
function wallClockRoundTrips(value: string, timeZone: string) {
  if (!isValidTimeZone(timeZone)) return false;
  const wallTime = Date.parse(`${value}:00.000Z`);
  if (!Number.isFinite(wallTime)) return false;
  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const wallClockAt = (instant: number) => {
    const parts = Object.fromEntries(
      clock.formatToParts(instant).map((part) => [part.type, part.value]),
    );
    return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  // Offsets on both sides of a clock change: a repeated hour is valid, a skipped hour is not.
  return [-86_400_000, 0, 86_400_000].some((dayOffset) => {
    const sample = wallTime + dayOffset;
    const shown = wallClockAt(sample);
    const zoneOffset = Date.parse(`${shown}:00.000Z`) - sample;
    return wallClockAt(wallTime - zoneOffset) === value;
  });
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isRealDate);
const wallClock = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => {
    const hour = Number(value.slice(11, 13));
    const minute = Number(value.slice(14, 16));
    return hour < 24 && minute < 60 && isRealDate(value.slice(0, 10));
  });
const timezone = z.string().min(1).refine(isValidTimeZone);
export const publicConventionSlugSchema = z
  .string()
  .min(2)
  .max(96)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** Strict public shape. Unknown and private fields are stripped before responses. */
export const publicConventionSchema = z
  .object({
    id: z.string().min(1),
    slug: publicConventionSlugSchema,
    name: z.string().min(1),
    acronym: z.string(),
    city: z.string(),
    region: z.string(),
    country: z.string(),
    startsOn: isoDate,
    endsOn: isoDate,
    timezone,
    venue: z.string(),
    availability,
    scheduleStatus,
    revision: z.number().int().positive(),
    sessions: z.array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(1),
        description: z.string(),
        room: z.string(),
        startsAt: wallClock,
        endsAt: wallClock,
        status: z.enum(["scheduled", "cancelled"]),
      }),
    ),
  })
  .refine((value) => value.startsOn <= value.endsOn)
  .refine((value) =>
    value.sessions.every(
      (session) =>
        wallClockRoundTrips(session.startsAt, value.timezone) &&
        wallClockRoundTrips(session.endsAt, value.timezone),
    ),
  );

export type PublicConvention = z.infer<typeof publicConventionSchema>;

/** The slice of D1 the read queries use, so tests can hand in a fake. */
export interface PublishedCatalogDatabase {
  prepare(query: string): {
    bind(...values: (string | number)[]): {
      first<T>(): Promise<T | null>;
    };
    all<T>(): Promise<{ results?: T[] }>;
  };
}

export class CatalogUnavailableError extends Error {
  constructor(message = "Public catalog binding is unavailable.") {
    super(message);
    this.name = "CatalogUnavailableError";
  }
}

/** Keep the writable D1 handle inside this read-query module. */
function requireCatalogDatabase(env: Bindings): PublishedCatalogDatabase {
  if (!env.CATALOG_DB) throw new CatalogUnavailableError();
  return env.CATALOG_DB;
}

export function parsePublicSnapshot(json: string): PublicConvention {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("Published catalog snapshot is not valid JSON.");
  }
  const parsed = publicConventionSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(
      "Published catalog snapshot does not match the public schema.",
    );
  }
  return parsed.data;
}

export type PublicConventionIndex = Omit<PublicConvention, "sessions"> & {
  sessionCount: number;
};

export async function listPublishedSnapshots(
  database: PublishedCatalogDatabase,
) {
  const result = await database
    .prepare(
      `SELECT r.index_json
       FROM convention_revisions r
       JOIN conventions c ON c.id = r.convention_id AND c.published_revision = r.revision
      WHERE c.status = 'published' AND c.published_slug IS NOT NULL
        AND c.published_slug = json_extract(r.index_json, '$.slug')
      ORDER BY json_extract(r.index_json, '$.startsOn'), json_extract(r.index_json, '$.name')`,
    )
    .all<{ index_json: string }>();
  const conventions: PublicConventionIndex[] = [];
  for (const row of result.results ?? []) {
    try {
      const value: unknown = JSON.parse(row.index_json);
      if (typeof value !== "object" || value === null || Array.isArray(value))
        continue;
      const index = value as Record<string, unknown>;
      const parsed = publicConventionSchema.safeParse({
        ...index,
        sessions: [],
      });
      if (
        parsed.success &&
        Number.isInteger(index.sessionCount) &&
        (index.sessionCount as number) >= 0
      ) {
        const { sessions: _sessions, ...metadata } = parsed.data;
        conventions.push({
          ...metadata,
          sessionCount: index.sessionCount as number,
        });
      }
    } catch {
      /* Ignore an invalid stored index. */
    }
  }
  return conventions;
}

export async function getPublishedSnapshot(
  database: PublishedCatalogDatabase,
  slug: string,
) {
  const result = await database
    .prepare(
      `SELECT r.snapshot_json
         FROM convention_revisions r
         JOIN conventions c
           ON c.id = r.convention_id
          AND c.published_revision = r.revision
        WHERE c.status = 'published'
          AND c.published_slug = ?
        LIMIT 1`,
    )
    .bind(slug)
    .first<{ snapshot_json: string }>();
  if (!result) return null;
  try {
    const convention = parsePublicSnapshot(result.snapshot_json);
    if (convention.slug !== slug) return null;
    return convention;
  } catch (error) {
    console.error(
      "catalog: skipped a published snapshot",
      error instanceof Error ? error.message : "invalid",
    );
    return null;
  }
}

export async function getPublishedRevisionSnapshot(
  database: PublishedCatalogDatabase,
  slug: string,
  revision: number,
) {
  const row = await database
    .prepare(
      `SELECT r.snapshot_json FROM convention_revisions r
       JOIN conventions c ON c.id = r.convention_id
      WHERE c.status = 'published' AND c.published_slug = ? AND r.revision = ? LIMIT 1`,
    )
    .bind(slug, revision)
    .first<{ snapshot_json: string }>();
  if (!row) return null;
  try {
    const snapshot = parsePublicSnapshot(row.snapshot_json);
    return snapshot.slug === slug && snapshot.revision === revision
      ? snapshot
      : null;
  } catch {
    return null;
  }
}

export function getPublicPublishedRevisionSnapshot(
  env: Bindings,
  slug: string,
  revision: number,
) {
  return getPublishedRevisionSnapshot(
    requireCatalogDatabase(env),
    slug,
    revision,
  );
}

/**
 * The two reads the API exposes. Handlers get these and nothing else: the
 * raw handle never leaves this module, so no other file can run its own SQL
 * against the writable binding.
 */
export function listPublicPublishedSnapshots(env: Bindings) {
  return listPublishedSnapshots(requireCatalogDatabase(env));
}

export function getPublicPublishedSnapshot(env: Bindings, slug: string) {
  return getPublishedSnapshot(requireCatalogDatabase(env), slug);
}
