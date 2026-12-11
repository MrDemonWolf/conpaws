import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import type { Bindings } from "./bindings";
import {
  getPublicPublishedRevisionSnapshot,
  getPublicPublishedSnapshot,
  listPublicPublishedSnapshots,
  type PublicConvention,
  publicConventionSlugSchema,
} from "./catalog";

/**
 * The public API at api.conpaws.com.
 *
 * Today it is the read-only convention catalog the native app downloads;
 * the planned Hono + tRPC + Better-Auth backend grows out of this Worker.
 * Routes are versioned under /v1 and never carry an /api prefix: the host
 * already says what this is.
 */

// s-maxage is honoured by Workers Cache (enabled on the Worker in
// alchemy.run.ts and wrangler.jsonc); max-age=0 keeps clients revalidating.
const CATALOG_CACHE =
  "public, max-age=0, s-maxage=30, stale-while-revalidate=120";
const REVISION_CACHE = "public, max-age=31536000, s-maxage=31536000, immutable";

const CATALOG_ERRORS = {
  400: "invalid_request",
  404: "not_found",
  503: "catalog_unavailable",
} as const;

function catalogJson(
  body: unknown,
  cacheControl = CATALOG_CACHE,
  status = 200,
) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function catalogError(
  status: keyof typeof CATALOG_ERRORS,
  cacheControl = status === 404 ? "public, max-age=0, s-maxage=30" : "no-store",
) {
  return catalogJson({ error: CATALOG_ERRORS[status] }, cacheControl, status);
}

type CatalogRead = (c: Context<{ Bindings: Bindings }>) => Promise<Response>;

function catalogRoute(read: CatalogRead): CatalogRead {
  return async (c) => {
    // Reject cache-busting variants before any D1 read, only on matched routes.
    const { search, pathname } = new URL(c.req.url);
    if (search) return catalogError(400);
    if (pathname.includes("%")) return catalogError(404);
    try {
      return await read(c);
    } catch {
      return catalogError(503);
    }
  };
}

function bySlug(body: (convention: PublicConvention) => unknown) {
  return catalogRoute(async (c) => {
    const slug = publicConventionSlugSchema.safeParse(c.req.param("slug"));
    if (!slug.success) return catalogError(404);
    const convention = await getPublicPublishedSnapshot(c.env, slug.data);
    return convention ? catalogJson(body(convention)) : catalogError(404);
  });
}

function scheduleMetadata(convention: PublicConvention) {
  return {
    version: 1,
    conventionId: convention.id,
    slug: convention.slug,
    revision: convention.revision,
    timezone: convention.timezone,
    status: convention.scheduleStatus,
  };
}

export function createApp() {
  const app = new Hono<{ Bindings: Bindings }>();

  // A public, read-only catalog: any origin may read it from a browser.
  app.use(
    "/v1/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "HEAD", "OPTIONS"],
      maxAge: 86_400,
    }),
  );

  app.get("/health", (c) =>
    c.json({ status: "ok" }, 200, { "Cache-Control": "no-store" }),
  );

  app.get(
    "/v1/conventions",
    catalogRoute(async (c) => {
      const conventions = await listPublicPublishedSnapshots(c.env);
      return catalogJson({
        version: 1,
        conventions: conventions.map((convention) => ({
          ...convention,
          sessions: [],
        })),
      });
    }),
  );

  app.get(
    "/v1/conventions/:slug",
    bySlug((convention) => ({ version: 1, convention })),
  );

  app.get(
    "/v1/conventions/:slug/schedule",
    bySlug((convention) => ({
      ...scheduleMetadata(convention),
      sessions: convention.sessions,
    })),
  );

  app.get(
    "/v1/editions/:id/schedule/:revision",
    catalogRoute(async (c) => {
      const id = c.req.param("id");
      const revisionText = c.req.param("revision");
      if (!id || !revisionText || !/^[1-9]\d*$/.test(revisionText))
        return catalogError(404);
      const revision = Number(revisionText);
      if (!Number.isSafeInteger(revision)) return catalogError(404);
      const convention = await getPublicPublishedRevisionSnapshot(
        c.env,
        id,
        revision,
      );
      if (!convention) return catalogError(404);
      return catalogJson(
        {
          ...scheduleMetadata(convention),
          providedBy: convention.providedBy,
          officialUrl: convention.officialUrl,
          sessions: convention.sessions,
        },
        REVISION_CACHE,
      );
    }),
  );

  app.notFound(() => catalogError(404, "no-store"));

  return app;
}
