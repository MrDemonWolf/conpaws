import { describe, expect, it } from "vitest";
import { languageAlternates, prefixedLocales } from "@/i18n/routing";
import { absoluteUrl } from "@/lib/site";
import { GET, sitemap } from "./sitemap.xml/route";

const ENGLISH_ONLY = [
  "/privacy",
  "/terms",
  "/support",
  "/updates",
  "/design-system",
] as const;

describe("sitemap hreflang alternates", () => {
  it("includes the English design-system reference without invented translations", () => {
    const reference = sitemap().find((entry) =>
      entry.url.endsWith("/design-system"),
    );
    expect(reference).toBeDefined();
    expect(reference?.alternates).toBeUndefined();
  });

  it("uses absolute site URLs for every language alternate", () => {
    const landing = sitemap().find((entry) => entry.url === absoluteUrl("/"));
    const languages = landing?.alternates?.languages;

    expect(languages).toBeDefined();
    for (const url of Object.values(languages ?? {})) {
      expect(url).toMatch(/^https?:\/\//);
    }
    expect(languages).toEqual(
      Object.fromEntries(
        Object.entries(languageAlternates("/")).map(([language, href]) => [
          language,
          absoluteUrl(href),
        ]),
      ),
    );
  });

  it("repeats the same hreflang map on every translation of a route", () => {
    const entries = sitemap();
    const english = entries.find((entry) => entry.url === absoluteUrl("/how"));
    const japanese = entries.find(
      (entry) => entry.url === absoluteUrl("/ja/how"),
    );
    expect(english?.alternates?.languages).toEqual(
      japanese?.alternates?.languages,
    );
    expect(english?.alternates?.languages?.en).toBe(absoluteUrl("/how"));
    expect(english?.alternates?.languages?.ja).toBe(absoluteUrl("/ja/how"));
  });

  it("lists legal, updates, and design-system once, with no locale prefix", () => {
    const entries = sitemap();
    for (const path of ENGLISH_ONLY) {
      const matches = entries.filter(
        (entry) => entry.url === absoluteUrl(path),
      );
      expect(matches).toHaveLength(1);
      expect(matches[0]?.alternates).toBeUndefined();
      for (const locale of prefixedLocales()) {
        expect(
          entries.some(
            (entry) => entry.url === absoluteUrl(`/${locale}${path}`),
          ),
        ).toBe(false);
      }
    }
  });

  it("caches sitemap.xml for an hour without changing the document", async () => {
    const { resolveSitemap } = await import(
      "next/dist/build/webpack/loaders/metadata/resolve-route-data"
    );
    const response = GET();

    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=3600, stale-while-revalidate=86400",
    );
    expect(response.headers.get("content-type")).toBe("application/xml");
    expect(await response.text()).toBe(resolveSitemap(sitemap()));
  });
});
