import assert from "node:assert/strict";
import { z } from "zod";
import { journey } from "../../../scripts/catalog-journey";

const origin = new URL(process.argv[2] ?? "");
const mode = process.argv[3];
assert(
  origin.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(origin.hostname) &&
    !origin.username &&
    !origin.password,
  "Run the catalog checks against a local Worker only.",
);
assert(mode === "empty" || mode === "published");

const privateFields = new Set([
  "orgId",
  "sourceVerifiedAt",
  "actorEmail",
  "updatedBy",
  "createdBy",
  "sourceUrl",
]);

async function get(path: string, status = 200): Promise<unknown> {
  const response = await fetch(new URL(path, origin), { redirect: "error" });
  assert.equal(response.status, status, path);
  return JSON.parse(await response.text(), (key, value: unknown) => {
    assert(!privateFields.has(key), "Private field in a public response.");
    return value;
  });
}

const health = z.object({ status: z.literal("ok") });
assert(health.safeParse(await get("/health")).success);
if (mode === "empty") {
  const unavailable = z.object({ error: z.literal("catalog_unavailable") });
  assert(unavailable.safeParse(await get("/v1/conventions", 503)).success);
  await get("/api/v1/conventions", 404);
} else {
  // An organizer publishes revision two after the admin handover.
  // The seeded preview remains a private draft.
  const edition = z.object({
    id: z.string().min(1),
    slug: z.literal(journey.slug),
    revision: z.literal(2),
    providedBy: z.literal("organizer"),
    timezone: z.literal("America/Chicago"),
  });
  const session = z.object({
    id: z.string().min(1),
    title: z.literal(journey.session.title),
    room: z.literal(journey.session.room),
    startsAt: z.literal(journey.session.startsAt),
    endsAt: z.literal(journey.session.endsAt),
    status: z.literal("scheduled"),
  });
  const listing = edition.extend({ scheduleStatus: z.literal("partial") });
  const index = z.object({
    conventions: z.tuple([
      listing.extend({
        sessionCount: z.literal(1),
        sessions: z.tuple([]),
      }),
    ]),
  });
  const result = index.safeParse(await get("/v1/conventions"));
  assert(
    result.success,
    "Only the organizer's second revision should be listed.",
  );
  const [published] = result.data.conventions;
  const detail = z.object({
    convention: listing.extend({ sessions: z.tuple([session]) }),
  });
  const current = detail.safeParse(
    await get(`/v1/conventions/${published.slug}`),
  );
  assert(current.success && current.data.convention.id === published.id);
  const schedule = edition.omit({ id: true }).extend({
    conventionId: z.literal(published.id),
    status: z.literal("partial"),
    sessions: z.tuple([session]),
  });
  const path = `/v1/editions/${encodeURIComponent(published.id)}/schedule`;
  const revision = schedule.safeParse(await get(`${path}/2`));
  assert(revision.success, "Expected the overnight session in revision two.");
  assert(
    revision.data.sessions[0].id === current.data.convention.sessions[0].id,
  );
  await get(`${path}/1`, 404);
  await get("/v1/conventions/conpaws-preview-con", 404);
}
console.log(`PASS: local API Worker (${mode} catalog)`);
