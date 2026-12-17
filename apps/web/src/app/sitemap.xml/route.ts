import type { MetadataRoute } from "next";

import { languageAlternates, prefixedLocales } from "@/i18n/routing";
import { LEGAL_LAST_UPDATED } from "@/lib/constants";
import { absoluteUrl, PUBLIC_ROUTES, type PublicRoute } from "@/lib/site";

const LEGAL_PATHS = new Set(["/privacy", "/terms", "/support"]);

/**
 * Serves /sitemap.xml from the same route list llms.txt reads.
 *
 * A metadata `sitemap.ts` cannot set a cache header. Next 16.4.6 hardcodes
 * `Cache-Control: public, max-age=0, must-revalidate` on that route, so the
 * Worker runs on every crawl. This handler sends the same document with the
 * hour-long public cache `/llms.txt` uses.
 *
 * `lastModified` is only set where we actually know it — the legal pages carry
 * a real reviewed date. The landing page gets none rather than a build
 * timestamp, which would claim the content changed every time we deployed and
 * teach crawlers to ignore the field.
 *
 * The landing page is emitted once per translated locale, and every one of
 * those entries carries the *same* full `alternates.languages` map. That
 * repetition is the specification, not an oversight: hreflang annotations have
 * to be reciprocal, and a set where `/de` points at `/` but `/` does not point
 * back at `/de` is discarded wholesale by Google rather than partially honoured.
 *
 * Translated routes carry reciprocal hreflang. Legal pages are English-only
 * MDX, so they appear once and carry no language alternates — claiming
 * alternates that do not exist is worse than claiming none.
 */
const EDGE_CACHE = "public, max-age=3600, stale-while-revalidate=86400";

function alternatesFor(path: string) {
  return {
    languages: Object.fromEntries(
      Object.entries(languageAlternates(path)).map(([language, href]) => [
        language,
        absoluteUrl(href),
      ]),
    ),
  };
}

function localizedEntries(route: PublicRoute): MetadataRoute.Sitemap {
  const alternates = alternatesFor(route.path);
  const english: MetadataRoute.Sitemap[number] = {
    url: absoluteUrl(route.path),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
    alternates,
  };
  return [
    english,
    ...prefixedLocales().map((locale) => ({
      url: absoluteUrl(`/${locale}${route.path === "/" ? "" : route.path}`),
      changeFrequency: route.changeFrequency,
      priority: Math.max(0.5, route.priority - 0.1),
      alternates,
    })),
  ];
}

export function sitemap(): MetadataRoute.Sitemap {
  const legalDate = new Date(LEGAL_LAST_UPDATED);

  return PUBLIC_ROUTES.flatMap((route) => {
    if (route.translated) return localizedEntries(route);
    return [
      {
        url: absoluteUrl(route.path),
        changeFrequency: route.changeFrequency,
        priority: route.priority,
        ...(LEGAL_PATHS.has(route.path) ? { lastModified: legalDate } : {}),
      },
    ];
  });
}

export function GET(): Response {
  return new Response(renderSitemap(sitemap()), {
    headers: {
      "content-type": "application/xml",
      "cache-control": EDGE_CACHE,
    },
  });
}

/** Same bytes as Next's metadata sitemap renderer for the fields we emit. */
function renderSitemap(data: MetadataRoute.Sitemap): string {
  const hasAlternates = data.some(
    (item) => Object.keys(item.alternates ?? {}).length > 0,
  );
  let content = '<?xml version="1.0" encoding="UTF-8"?>\n';
  content += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  content += hasAlternates
    ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
    : ">\n";

  for (const item of data) {
    content += "<url>\n";
    content += `<loc>${item.url}</loc>\n`;
    const languages = item.alternates?.languages;
    if (languages) {
      for (const [language, href] of Object.entries(languages)) {
        if (!href) continue;
        content += `<xhtml:link rel="alternate" hreflang="${language}" href="${href}" />\n`;
      }
    }
    if (item.lastModified) {
      const serialized =
        item.lastModified instanceof Date
          ? item.lastModified.toISOString()
          : item.lastModified;
      content += `<lastmod>${serialized}</lastmod>\n`;
    }
    if (item.changeFrequency) {
      content += `<changefreq>${item.changeFrequency}</changefreq>\n`;
    }
    if (typeof item.priority === "number") {
      content += `<priority>${item.priority}</priority>\n`;
    }
    content += "</url>\n";
  }

  content += "</urlset>\n";
  return content;
}
