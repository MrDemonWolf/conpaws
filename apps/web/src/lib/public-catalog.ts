import { PUBLIC_CATALOG_SLUG } from "@conpaws/catalog/slug";
import { cache } from "react";
import { z } from "zod";

/** Public read of api.conpaws.com. The website does not keep a second catalog. */
export const PUBLIC_CATALOG_ORIGIN = "https://api.conpaws.com";

const slugSchema = z.string().regex(PUBLIC_CATALOG_SLUG);

const sessionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  room: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  status: z.enum(["scheduled", "cancelled"]),
});

const conventionSchema = z.object({
  id: z.string().min(1),
  slug: slugSchema,
  name: z.string().min(1),
  city: z.string(),
  region: z.string(),
  startsOn: z.string(),
  endsOn: z.string(),
  timezone: z.string().min(1),
  venue: z.string(),
  officialUrl: z.string().optional().default(""),
  providedBy: z.enum(["conpaws_staff", "organizer"]).default("conpaws_staff"),
  scheduleStatus: z.enum(["not-released", "partial", "complete"]),
  revision: z.number().int().positive(),
  sessionCount: z.number().int().nonnegative().optional(),
  sessions: z.array(sessionSchema).default([]),
});

export type PublicCatalogConvention = z.infer<typeof conventionSchema>;

export type CatalogRead<T> =
  | { ok: true; data: T }
  | { ok: false; status: 404 | 503 };

export function catalogOrigin(): string {
  const configured = process.env.CONPAWS_PUBLIC_API_ORIGIN?.trim().replace(
    /\/$/,
    "",
  );
  return configured || PUBLIC_CATALOG_ORIGIN;
}

/** Opens the installed app on the catalog download for this slug. */
export function appFindLink(slug: string): string | null {
  if (!slugSchema.safeParse(slug).success) return null;
  return `conpaws://convention/find/${slug}`;
}

async function readJson(path: string): Promise<CatalogRead<unknown>> {
  try {
    const response = await fetch(`${catalogOrigin()}${path}`, {
      next: { revalidate: 30 },
    });
    if (response.status === 404) return { ok: false, status: 404 };
    if (!response.ok) return { ok: false, status: 503 };
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false, status: 503 };
  }
}

export const readPublishedConventions = cache(
  async (): Promise<CatalogRead<PublicCatalogConvention[]>> => {
    const body = await readJson("/v1/conventions");
    if (!body.ok) return body;
    const parsed = z
      .object({ conventions: z.array(conventionSchema) })
      .safeParse(body.data);
    if (!parsed.success) return { ok: false, status: 503 };
    return { ok: true, data: parsed.data.conventions };
  },
);

export const readPublishedConvention = cache(
  async (slug: string): Promise<CatalogRead<PublicCatalogConvention>> => {
    if (!slugSchema.safeParse(slug).success) return { ok: false, status: 404 };
    const body = await readJson(`/v1/conventions/${slug}`);
    if (!body.ok) return body;
    const parsed = z
      .object({ convention: conventionSchema })
      .safeParse(body.data);
    if (!parsed.success) return { ok: false, status: 503 };
    return { ok: true, data: parsed.data.convention };
  },
);
