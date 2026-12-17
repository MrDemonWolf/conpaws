import { tzOffset } from "@date-fns/tz";
import { isValidTimeZone } from "@/lib/convention-time";

export const CATALOG_AVAILABILITIES = [
  "unknown",
  "not-open",
  "open",
  "waitlist",
  "sold-out",
  "closed",
] as const;

export const CATALOG_SCHEDULE_STATUSES = [
  "not-released",
  "partial",
  "complete",
] as const;

export interface CatalogSession {
  id: string;
  title: string;
  description: string;
  room: string;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "cancelled";
}

export interface CatalogEdition {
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
  availability: (typeof CATALOG_AVAILABILITIES)[number];
  scheduleStatus: (typeof CATALOG_SCHEDULE_STATUSES)[number];
  revision: number;
  sessionCount: number;
}

export interface CatalogScheduleResponse {
  version: 1;
  conventionId: string;
  slug: string;
  revision: number;
  timezone: string;
  status: (typeof CATALOG_SCHEDULE_STATUSES)[number];
  sessions: CatalogSession[];
  officialUrl?: string;
  providedBy?: "conpaws_staff" | "organizer";
}

export type CatalogSchedule = CatalogScheduleResponse;

export type CatalogProvider = "conpaws_staff" | "organizer";

/** Unknown or legacy values stay on the staff catalog. */
export function catalogProvidedBy(value: unknown): CatalogProvider {
  return value === "organizer" ? "organizer" : "conpaws_staff";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function isWallClock(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
  )
    return false;
  const day = value.slice(0, 10);
  const clock = value.slice(11);
  if (!isDateKey(day)) return false;
  const [hour, minute] = clock.split(":").map(Number);
  return hour < 24 && minute < 60;
}

function isScheduleStatus(
  value: unknown,
): value is CatalogScheduleResponse["status"] {
  return CATALOG_SCHEDULE_STATUSES.includes(
    value as CatalogScheduleResponse["status"],
  );
}

function isSession(value: unknown, timezone: string): value is CatalogSession {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.title) &&
    typeof value.description === "string" &&
    typeof value.room === "string" &&
    catalogSessionInstant(value.startsAt, timezone) !== null &&
    catalogSessionInstant(value.endsAt, timezone) !== null &&
    (value.status === "scheduled" || value.status === "cancelled")
  );
}

function isSessionList(
  value: unknown,
  timezone: string,
): value is CatalogSession[] {
  return (
    Array.isArray(value) &&
    value.every((session) => isSession(session, timezone))
  );
}

export function isCatalogEdition(value: unknown): value is CatalogEdition {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.slug) &&
    isNonEmptyString(value.name) &&
    typeof value.acronym === "string" &&
    typeof value.city === "string" &&
    typeof value.region === "string" &&
    typeof value.country === "string" &&
    isDateKey(value.startsOn) &&
    isDateKey(value.endsOn) &&
    value.startsOn <= value.endsOn &&
    isValidTimeZone(value.timezone) &&
    typeof value.venue === "string" &&
    (value.officialUrl === undefined ||
      typeof value.officialUrl === "string") &&
    (value.providedBy === undefined || typeof value.providedBy === "string") &&
    CATALOG_AVAILABILITIES.includes(
      value.availability as CatalogEdition["availability"],
    ) &&
    isScheduleStatus(value.scheduleStatus) &&
    Number.isInteger(value.revision) &&
    (value.revision as number) > 0 &&
    (value.sessionCount === undefined
      ? isSessionList(value.sessions, value.timezone)
      : Number.isInteger(value.sessionCount) &&
        (value.sessionCount as number) >= 0)
  );
}

export function isCatalogListResponse(
  value: unknown,
): value is { version: 1; conventions: unknown[] } {
  return (
    isRecord(value) && value.version === 1 && Array.isArray(value.conventions)
  );
}

/** `GET /v1/conventions/{slug}` — one edition, not the index. */
export function isCatalogEditionResponse(
  value: unknown,
): value is { version: 1; convention: CatalogEdition } {
  return (
    isRecord(value) && value.version === 1 && isCatalogEdition(value.convention)
  );
}

export function isCatalogScheduleResponse(
  value: unknown,
): value is CatalogScheduleResponse {
  return (
    isRecord(value) &&
    value.version === 1 &&
    isNonEmptyString(value.conventionId) &&
    isNonEmptyString(value.slug) &&
    Number.isInteger(value.revision) &&
    (value.revision as number) > 0 &&
    isValidTimeZone(value.timezone) &&
    isScheduleStatus(value.status) &&
    (value.providedBy === undefined || typeof value.providedBy === "string") &&
    isSessionList(value.sessions, value.timezone)
  );
}

/**
 * Catalog v1 omits the UTC offset. Like the Watch, choose the first occurrence
 * of a repeated minute, regardless of the device zone. Callers validate the
 * convention zone once per schedule.
 */
export function catalogSessionInstant(
  value: unknown,
  timezone: string,
): Date | null {
  if (!isWallClock(value)) return null;
  const wall = Date.parse(`${value}:00Z`);
  const priorOffset = tzOffset(timezone, new Date(wall - 86_400_000));
  if (!Number.isFinite(priorOffset)) return null;
  const first = new Date(wall - priorOffset * 60_000);
  const offset = tzOffset(timezone, first);
  if (offset === priorOffset) return first;

  // The offset changed. Retry with the new offset and reject a skipped
  // minute if neither candidate round-trips to the requested wall clock.
  const corrected = new Date(wall - offset * 60_000);
  return tzOffset(timezone, corrected) === offset ? corrected : null;
}
