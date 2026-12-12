import assert from "node:assert/strict";
import { z } from "zod";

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
    slug: z.literal("fictional-journey"),
    revision: z.literal(2),
    providedBy: z.literal("organizer"),
  });
  const index = z.object({ conventions: z.tuple([edition]) });
  const result = index.safeParse(await get("/v1/conventions"));
  assert(
    result.success,
    "Only the organizer's second revision should be listed.",
  );
  const [published] = result.data.conventions;
  const detail = z.object({ convention: edition });
  const current = detail.safeParse(
    await get(`/v1/conventions/${published.slug}`),
  );
  assert(current.success && current.data.convention.id === published.id);
  const schedule = edition.omit({ id: true }).extend({
    conventionId: z.literal(published.id),
    sessions: z.array(z.unknown()),
  });
  const path = `/v1/editions/${encodeURIComponent(published.id)}/schedule`;
  assert(schedule.safeParse(await get(`${path}/2`)).success);
  await get(`${path}/1`, 404);
  await get("/v1/conventions/conpaws-preview-con", 404);
}
console.log(`PASS: local API Worker (${mode} catalog)`);
