import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { LAUNCH } from "@/content/launch";
import { createDb } from "../../../db";
import { type WaitlistInsert, waitlist } from "../../../db/schema";
import { readBodyWithLimit } from "../../../lib/body-limit";
import { CONSENT_COPY } from "../../../lib/consent";
import { readListmonkConfig } from "../../../lib/listmonk";
import {
  BADGE_NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  signupValidation,
} from "../../../lib/signup-feedback";
import { MIN_ELAPSED_MS } from "../../../lib/signup-timing";
import { verifyTurnstile } from "../../../lib/turnstile";
import {
  claimRow,
  ipBucket,
  MAX_SIGNUPS_PER_IP,
  MAX_SYNC_ATTEMPTS,
  resendAllowed,
  SIGNUP_WINDOW_MS,
  signupAllowedFromIp,
  syncRow,
} from "../../../lib/waitlist";

/**
 * Waitlist signup.
 *
 * Order of operations:
 *   honeypot + timing gate → Turnstile → per-IP cap → D1 insert →
 *   listmonk DOI in waitUntil
 *
 * D1 is written before listmonk is contacted, deliberately. An ESP outage must
 * never fail the visitor's submission — the row lands with `synced_at` NULL and
 * the hourly reconciler (apps/web/workers/reconcile.ts) replays it.
 *
 * When the bindings or secrets are absent the route fails closed with 503
 * rather than logging an address it cannot store. That is also the state the
 * public site ships in until the waitlist is opened.
 */

const Body = z.object({
  // Normalised before validation: a trailing space or a capitalised domain is a
  // typo, not a malformed address, and lowercasing here is what makes the
  // unique index on `email` actually mean one address per person.
  email: z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_MAX_LENGTH)),
  name: z
    .string()
    .max(BADGE_NAME_MAX_LENGTH)
    .refine((value) => !/\p{Cc}/u.test(value))
    .trim()
    .regex(/^[\p{L}\p{M}\p{N} '’-]*$/u)
    .optional()
    .default(""),
  favoriteSeason: z.string().max(200).optional().default(""),
  elapsedMs: z.number().int().nonnegative().optional().default(0),
  turnstileToken: z.string().max(2048).optional().default(""),
  utmSource: cappedText(120),
  utmMedium: cappedText(120),
  utmCampaign: cappedText(120),
});

/** Campaign tags are analytics. A long one must not fail the signup. */
function cappedText(max: number) {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.slice(0, max) : value),
    z.string().max(max).optional(),
  );
}

async function admitWaitlistRow(
  d1: CloudflareEnv["DB"],
  row: WaitlistInsert & { id: string },
): Promise<"inserted" | "duplicate" | "limited"> {
  const result = await d1
    .prepare(
      `INSERT INTO waitlist (
        id, email, name, status, source, consent_copy, ip, ip_bucket, user_agent, country,
        referer, utm_source, utm_medium, utm_campaign, sync_attempts,
        sync_attempted_at
      )
      SELECT ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM waitlist WHERE email = ?)
         OR (SELECT COUNT(*) FROM waitlist WHERE ip_bucket = ? AND created_at >= ?) < ?
      ON CONFLICT(email) DO UPDATE SET email = excluded.email
      RETURNING id`,
    )
    .bind(
      row.id,
      row.email,
      row.name,
      row.source,
      row.consentCopy,
      row.ip,
      row.ipBucket,
      row.userAgent,
      row.country,
      row.referer,
      row.utmSource,
      row.utmMedium,
      row.utmCampaign,
      row.syncAttempts,
      row.syncAttemptedAt?.getTime() ?? null,
      row.email,
      row.ipBucket,
      Date.now() - SIGNUP_WINDOW_MS,
      MAX_SIGNUPS_PER_IP,
    )
    .all<{ id: string }>();

  const id = result.results[0]?.id;
  if (!id) return "limited";
  return id === row.id ? "inserted" : "duplicate";
}

/**
 * Fail-closed 503 for a misconfigured or unreachable backend.
 *
 * The wording matters. This used to say "Beta registration is not open yet"
 * with `Retry-After: 86400`, which was true while the form was shut but became
 * a lie the moment signups opened: a D1 or listmonk outage would tell the
 * visitor the beta had not started and to come back tomorrow. The deliberate
 * closed state is returned separately as `{ error: "closed" }`.
 */
function unavailable() {
  return Response.json(
    {
      error:
        "Signups are temporarily unavailable. Please try again in a few minutes.",
    },
    { status: 503, headers: { "Retry-After": "300" } },
  );
}

export async function POST(request: Request) {
  if (LAUNCH.mode !== "waitlist") return unavailable();

  // Bound the read before anything parses it. Zod's field caps are applied to
  // a value that has already been decoded, so on their own they still let an
  // unauthenticated caller spend the Worker's memory on a payload that was
  // never going to validate.
  const raw = await readBodyWithLimit(request);
  if (raw === null) {
    return Response.json(
      { error: "That request was too large." },
      {
        status: 413,
      },
    );
  }

  let parsed: z.infer<typeof Body>;
  try {
    parsed = Body.parse(JSON.parse(raw));
  } catch (error) {
    // Name the field that failed: a rejected name used to come back as
    // "That email doesn't look right", which sent people to fix the wrong box.
    const nameFailed =
      error instanceof z.ZodError &&
      error.issues.some((issue) => issue.path[0] === "name");
    return Response.json(
      {
        error: nameFailed ? signupValidation.name : signupValidation.email,
      },
      { status: 400 },
    );
  }

  let env: CloudflareEnv;
  let ctx: { waitUntil: (promise: Promise<unknown>) => void };
  try {
    const cloudflare = getCloudflareContext();
    env = cloudflare.env;
    ctx = cloudflare.ctx;
  } catch {
    // No Worker context: local `next dev` without bindings, or a unit test.
    return unavailable();
  }

  // Only a literal true opens real signups; missing or misspelled deploy config must fail closed.
  const acceptanceSwitch = env.WAITLIST_ACCEPTING_SIGNUPS;
  if (acceptanceSwitch !== "true") {
    if (acceptanceSwitch !== "false") {
      console.error("waitlist: signups closed, acceptance switch invalid", {
        configured: Boolean(acceptanceSwitch),
      });
    }
    return Response.json({ error: "closed" }, { status: 503 });
  }

  // Silently accept bot submissions and log only a bounded reason label.
  if (parsed.favoriteSeason.length > 0) {
    console.info("waitlist.rejected", { reason: "honeypot" });
    return Response.json({ ok: true });
  }
  if (parsed.elapsedMs < MIN_ELAPSED_MS) {
    console.info("waitlist.rejected", { reason: "timing" });
    return Response.json({ ok: true });
  }

  const listmonk = readListmonkConfig(env);
  const turnstileSecret = env.TURNSTILE_SECRET_KEY;
  if (!env.DB || !listmonk || !turnstileSecret) {
    // Named, because failing closed is silent by design and therefore
    // indistinguishable from working. If a variable is dropped from repo
    // settings after the deploy-time group check has passed, every visitor
    // gets "temporarily unavailable" and Workers observability shows nothing
    // at all. The reconciler on this same config already logs; this is the
    // matching line for the request path. No values, only which are missing.
    console.error("waitlist: signups unavailable, configuration incomplete", {
      db: Boolean(env.DB),
      listmonk: Boolean(listmonk),
      turnstile: Boolean(turnstileSecret),
    });
    return unavailable();
  }

  const ip = request.headers.get("cf-connecting-ip");

  if (!(await verifyTurnstile(turnstileSecret, parsed.turnstileToken, ip))) {
    return Response.json(
      { error: signupValidation.verification },
      { status: 400 },
    );
  }

  // Count this connection before looking up the address. A full bucket must
  // answer 429 for a known email and a new one alike, or the status itself
  // says whether that address is already on the list.
  const bucket = ipBucket(ip);
  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM waitlist
     WHERE ip_bucket = ?1 AND created_at >= ?2`,
  )
    .bind(bucket, Date.now() - SIGNUP_WINDOW_MS)
    .all<{ count: number }>();
  if (!signupAllowedFromIp(Number(recent.results[0]?.count ?? 0))) {
    return Response.json(
      { error: "Too many signups from this connection. Try again later." },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }

  const email = parsed.email;
  const db = createDb(env.DB);

  const [existing] = await db
    .select({
      id: waitlist.id,
      email: waitlist.email,
      name: waitlist.name,
      status: waitlist.status,
      erasedAt: waitlist.erasedAt,
      syncedAt: waitlist.syncedAt,
      syncAttempts: waitlist.syncAttempts,
      syncAttemptedAt: waitlist.syncAttemptedAt,
      syncError: waitlist.syncError,
    })
    .from(waitlist)
    .where(eq(waitlist.email, email))
    .limit(1);

  if (existing) {
    if (existing.erasedAt) return Response.json({ ok: true });
    // Already known. Re-sending the confirmation only makes sense while
    // listmonk has never accepted this address, and never faster than the
    // cooldown —
    // otherwise the form is a way to mailbomb someone else's inbox one
    // submission at a time.
    const resendable =
      existing.syncedAt === null &&
      existing.status === "pending" &&
      existing.syncAttempts < MAX_SYNC_ATTEMPTS &&
      resendAllowed(existing.syncAttemptedAt);

    if (resendable) {
      // Compare-and-set: only the request that actually moves the attempt
      // counter gets to send. Two concurrent resubmissions both read the same
      // row, so without this claim both would fire a confirmation email.
      if (await claimRow(db, existing)) {
        ctx.waitUntil(
          syncRow(db, listmonk, {
            ...existing,
            syncAttempts: existing.syncAttempts + 1,
          }),
        );
      }
    }

    return Response.json({ ok: true });
  }

  const row = {
    id: crypto.randomUUID(),
    email,
    name: parsed.name,
    consentCopy: CONSENT_COPY,
    source: "web",
    ip,
    ipBucket: ipBucket(ip),
    userAgent: request.headers.get("user-agent"),
    country: request.headers.get("cf-ipcountry"),
    referer: request.headers.get("referer"),
    utmSource: parsed.utmSource ?? null,
    utmMedium: parsed.utmMedium ?? null,
    utmCampaign: parsed.utmCampaign ?? null,
    // The insert IS this address's first send claim: stamping the attempt here
    // is what starts the resend cooldown. Without it a second submission
    // moments later would see a fresh-looking row and send again.
    syncAttempts: 1,
    syncAttemptedAt: new Date(),
  } satisfies WaitlistInsert;

  // Admission and insertion are one SQLite statement. Concurrent distinct
  // addresses cannot all observe the same pre-insert count and overrun the cap.
  const admission = await admitWaitlistRow(env.DB, row);
  if (admission === "limited") {
    return Response.json(
      { error: "Too many signups from this connection. Try again later." },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }

  if (admission === "inserted") {
    ctx.waitUntil(syncRow(db, listmonk, row));
  }

  return Response.json({ ok: true });
}
