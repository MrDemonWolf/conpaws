import { env } from "@conpaws/env/web";
import { LAUNCH } from "@/content/launch";

export const SITE_URL = env.NEXT_PUBLIC_SITE_URL;

/**
 * True only when this deploy is serving the canonical domain.
 *
 * Preview deploys land on `*.workers.dev` with the same code, and a preview
 * that gets indexed competes with the real site for its own terms. `robots.ts`
 * reads this to fail closed: anything that is not conpaws.com asks not to be
 * crawled at all.
 */
export const IS_CANONICAL_HOST = new URL(SITE_URL).hostname === "conpaws.com";

export interface PublicRoute {
  path: string;
  /** Used as the link text in llms.txt. */
  title: string;
  /** One line, written for a reader who has not seen the page. */
  summary: string;
  changeFrequency: "daily" | "weekly" | "monthly" | "yearly";
  priority: number;
  /** Omitted where we do not have an honest date — better absent than invented. */
  lastModified?: string;
  /** Published in every locale, with reciprocal hreflang. */
  translated?: boolean;
}

/**
 * Every publicly indexable route.
 *
 * `sitemap.ts` and `llms.txt` both read this list, so a page cannot appear in
 * one and be missing from the other — which is the usual way these two drift.
 *
 * `/confirmed` is deliberately absent: it is `noindex` because it duplicates
 * landing-page copy and has no search value. `/api/*` is absent for the
 * obvious reason.
 */
export const PUBLIC_ROUTES: readonly PublicRoute[] = [
  {
    path: "/",
    title: "ConPaws",
    summary:
      LAUNCH.mode === "live"
        ? "What ConPaws is, who it is for, and links to download the app."
        : "Plan a furry convention offline with ConPaws for iOS and Android, and join the beta waitlist.",
    changeFrequency: "weekly",
    priority: 1,
    translated: true,
  },
  {
    path: "/c",
    title: "Published schedules",
    summary:
      "Browse furry convention schedules published in the ConPaws catalog.",
    changeFrequency: "daily",
    priority: 0.8,
    translated: true,
  },
  {
    path: "/how",
    title: "How ConPaws works",
    summary:
      "See how attendees plan their weekend and how convention teams, publishers, and ConPaws staff maintain public schedules.",
    changeFrequency: "monthly",
    priority: 0.8,
    translated: true,
  },
  {
    path: "/how/attendees",
    title: "Attendees",
    summary:
      "Import a schedule, star events, set reminders, and keep the plan offline without an account.",
    changeFrequency: "monthly",
    priority: 0.7,
    translated: true,
  },
  {
    path: "/how/teams",
    title: "Convention teams",
    summary:
      "Learn how convention teams edit their listing and schedule in the catalog.",
    changeFrequency: "monthly",
    priority: 0.6,
    translated: true,
  },
  {
    path: "/how/publishers",
    title: "Publishers",
    summary:
      "Attendees see the last published snapshot. Draft edits stay private until the next publish.",
    changeFrequency: "monthly",
    priority: 0.6,
    translated: true,
  },
  {
    path: "/how/staff",
    title: "ConPaws staff",
    summary:
      "Learn how ConPaws staff set up organizations, assign conventions, and invite convention leads.",
    changeFrequency: "monthly",
    priority: 0.6,
    translated: true,
  },
  {
    path: "/updates",
    title: "Updates",
    summary: "Where ConPaws release notes will appear as they’re published.",
    changeFrequency: "monthly",
    priority: 0.5,
  },
  {
    path: "/design-system",
    title: "Design system",
    summary:
      "ConPaws colors, typography, components, interaction and accessibility guidance.",
    changeFrequency: "monthly",
    priority: 0.4,
  },
  {
    path: "/privacy",
    title: "Privacy Policy",
    summary:
      "What the app stores on your device, what the website collects, and what is never collected. The app is local-first and needs no account.",
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/terms",
    title: "Terms of Service",
    summary: "The terms covering use of the ConPaws app and website.",
    changeFrequency: "yearly",
    priority: 0.3,
  },
  {
    path: "/support",
    title: "Support",
    summary: "How to get help with ConPaws, and where to report a problem.",
    changeFrequency: "yearly",
    priority: 0.3,
  },
] as const;

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).href;
}
