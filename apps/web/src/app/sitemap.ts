import type { MetadataRoute } from "next";

import { languageAlternates, prefixedLocales } from "@/i18n/routing";
import { LEGAL_LAST_UPDATED } from "@/lib/constants";
import { absoluteUrl, PUBLIC_ROUTES, type PublicRoute } from "@/lib/site";

const LEGAL_PATHS = new Set(["/privacy", "/terms", "/support"]);

/**
 * Serves /sitemap.xml from the same route list llms.txt reads.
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

export default function sitemap(): MetadataRoute.Sitemap {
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
