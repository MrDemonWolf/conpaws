import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * robots.txt is the one surface where getting it wrong is expensive in both
 * directions: an allow-all on a preview lets it compete with the real site for
 * its own terms, and a disallow-all on production asks Google to forget us.
 *
 * The behaviour depends entirely on `NEXT_PUBLIC_SITE_URL`, which is read at
 * module scope, so every case re-imports with a fresh module registry.
 */
const EDGE_CACHE = "public, max-age=3600, stale-while-revalidate=86400";

async function loadRobots(siteUrl: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl);
  return import("./robots.txt/route");
}

async function robotsFor(siteUrl: string) {
  const { robots } = await loadRobots(siteUrl);
  return robots();
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("robots.txt", () => {
  it("lets crawlers in on the canonical host", async () => {
    const result = await robotsFor("https://conpaws.com");
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;

    expect(rule?.allow).toBe("/");
    expect(rule?.disallow).toEqual(["/api/", "/confirmed"]);
    expect(result.sitemap).toBe("https://conpaws.com/sitemap.xml");
  });

  it("asks a workers.dev preview not to be crawled at all", async () => {
    const result = await robotsFor("https://conpaws.mrdemonwolf.workers.dev");
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;

    expect(rule?.disallow).toBe("/");
    expect(rule?.allow).toBeUndefined();
    // No sitemap either: pointing a preview's robots.txt at the real site's
    // URLs is how a preview gets crawled for content it does not own.
    expect(result.sitemap).toBeUndefined();
  });

  it("treats an unset site URL as a preview, not as production", async () => {
    // The regression this guards: the schema used to default to
    // https://conpaws.com, so an unset variable read as canonical and the
    // disallow branch could never run anywhere.
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const { robots } = await import("./robots.txt/route");
    const result = robots();
    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;

    expect(rule?.disallow).toBe("/");
  });

  it("caches the response for an hour without changing who may index", async () => {
    const { resolveRobots } = await import(
      "next/dist/build/webpack/loaders/metadata/resolve-route-data"
    );

    const canonical = await loadRobots("https://conpaws.com");
    const canonicalResponse = canonical.GET();
    expect(canonicalResponse.headers.get("cache-control")).toBe(EDGE_CACHE);
    expect(canonicalResponse.headers.get("content-type")).toBe("text/plain");
    expect(await canonicalResponse.text()).toBe(
      resolveRobots(canonical.robots()),
    );

    const preview = await loadRobots("https://conpaws.mrdemonwolf.workers.dev");
    const previewResponse = preview.GET();
    expect(previewResponse.headers.get("cache-control")).toBe(EDGE_CACHE);
    const previewBody = await previewResponse.text();
    expect(previewBody).toBe(resolveRobots(preview.robots()));
    expect(previewBody).not.toContain("Sitemap:");
    expect(previewBody).not.toContain("conpaws.com");
  });
});
