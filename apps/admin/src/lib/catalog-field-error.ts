import type { z } from "zod";
import { messageForKey } from "./admin-error-message";
import { conventionInputSchema, scheduleEventInputSchema } from "./catalog";

const convention = conventionInputSchema.shape;
const session = scheduleEventInputSchema.shape;

function lengthHint({
  minLength,
  maxLength,
}: Pick<z.ZodString, "minLength" | "maxLength">) {
  return minLength
    ? `Enter between ${minLength} and ${maxLength} characters.`
    : `Use up to ${maxLength} characters.`;
}

const conventionFieldMessages = {
  name: lengthHint(convention.name),
  acronym: lengthHint(convention.acronym.unwrap()),
  slug: `Use ${convention.slug.minLength} to ${convention.slug.maxLength} lowercase letters, numbers and single hyphens.`,
  startsOn: "Enter a valid start date.",
  endsOn: "Enter a valid end date on or after the start date.",
  timezone: "Choose a valid IANA time zone.",
  venue: lengthHint(convention.venue.unwrap()),
  city: lengthHint(convention.city),
  region: lengthHint(convention.region.unwrap()),
  country: lengthHint(convention.country),
  officialUrl: "Use an HTTPS organizer website.",
  availability: "Choose a registration status from the list.",
  scheduleStatus: "Choose a schedule status from the list.",
  sourceVerifiedAt: "Enter the date you checked the organizer source.",
} satisfies Record<keyof typeof convention, string>;

const sessionFieldMessages = {
  title: lengthHint(session.title),
  description: lengthHint(session.description.unwrap()),
  room: lengthHint(session.room.unwrap()),
  startsAt: "Enter a valid local start date and time.",
  endsAt: "Enter a valid local end time after the start time.",
  status: "Choose a session status from the list.",
} satisfies Record<keyof typeof session, string>;

export function catalogFieldError(
  query: Record<string, string | string[] | undefined>,
  field: string,
) {
  if (query.field !== field) return undefined;
  if (
    query.error === "event-date" &&
    (field === "startsAt" || field === "endsAt")
  ) {
    return "Choose a date within the convention dates.";
  }
  if (query.error === "invalid")
    return messageForKey(conventionFieldMessages, field);
  if (query.error === "invalid-event")
    return messageForKey(sessionFieldMessages, field);
  return undefined;
}
