import type { MetadataRoute } from "next";

import { absoluteUrl, IS_CANONICAL_HOST, SITE_URL } from "@/lib/site";

/**
 * Serves /robots.txt.
 *
 * A metadata `robots.ts` cannot set this. Next 16.4.6's metadata route loader
 * always answers with `Cache-Control: public, max-age=0, must-revalidate`, so
 * the edge revalidates and the Worker runs on every crawl. A route handler can
 * keep the same document and send the hour-long public cache `/llms.txt` uses.
 *
 * Preview deploys run this same code on a `*.workers.dev` hostname. If one of
 * those gets crawled it competes with the real site for its own terms and can
 * outrank it, so anything that is not the canonical host asks to be left alone
 * entirely. Fail closed: an unrecognised host is treated as a preview.
 */
const EDGE_CACHE = "public, max-age=3600, stale-while-revalidate=86400";

export function robots(): MetadataRoute.Robots {
  if (!IS_CANONICAL_HOST) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // /api/* has nothing to index and /confirmed is already noindex —
        // saying so here keeps crawlers from spending budget to find that out.
        disallow: ["/api/", "/confirmed"],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: SITE_URL,
  };
}

export function GET(): Response {
  return new Response(renderRobots(robots()), {
    headers: {
      "content-type": "text/plain",
      "cache-control": EDGE_CACHE,
    },
  });
}

/** Same bytes as Next's metadata robots renderer for the fields we emit. */
function renderRobots(data: MetadataRoute.Robots): string {
  let content = "";
  const rules = Array.isArray(data.rules) ? data.rules : [data.rules];

  for (const rule of rules) {
    const userAgents = Array.isArray(rule.userAgent)
      ? rule.userAgent
      : [rule.userAgent ?? "*"];
    for (const agent of userAgents) {
      content += `User-Agent: ${agent}\n`;
    }
    for (const item of asList(rule.allow)) {
      content += `Allow: ${item}\n`;
    }
    for (const item of asList(rule.disallow)) {
      content += `Disallow: ${item}\n`;
    }
    content += "\n";
  }

  if (data.host) content += `Host: ${data.host}\n`;
  for (const item of asList(data.sitemap)) {
    content += `Sitemap: ${item}\n`;
  }
  return content;
}

function asList(value: string | string[] | undefined): string[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}
