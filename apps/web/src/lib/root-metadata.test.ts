import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { generateMetadata as generateEnglishMetadata } from "@/app/(marketing)/page";
import { metadata as updatesMetadata } from "@/app/(marketing)/updates/page";
import { generateMetadata as generateConventionMetadata } from "@/app/[locale]/c/[slug]/page";
import { generateMetadata as generateLocaleMetadata } from "@/app/[locale]/page";
import { howHubMetadata, howRoleMetadata } from "@/components/how-guide";
import { ROLE_SLUGS } from "@/content/roles";
import { getMessages } from "@/i18n";
import { localeHref, prefixedLocales } from "@/i18n/routing";
import { catalogIndexMetadata } from "@/lib/catalog-metadata";
import {
  conventionCardPath,
  OG_IMAGE_PATH,
  pageMetadata,
  rootMetadata,
  socialImagePath,
} from "@/lib/root-metadata";

const card = (url: string, alt = "ConPaws") => [
  { url, width: 1200, height: 630, alt },
];

describe("home metadata", () => {
  it("uses the existing 1200 × 630 social image", () => {
    const png = readFileSync(new URL("../../public/og.png", import.meta.url));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(OG_IMAGE_PATH).toBe("/og.png");
    expect(rootMetadata.openGraph?.images).toEqual(card("/og.png"));
    expect(rootMetadata.twitter?.images).toEqual(card("/og.png"));
  });

  it("sets the English home title, description, keywords and sharing cards", async () => {
    const meta = await generateEnglishMetadata({
      searchParams: Promise.resolve({}),
    });
    const title = "ConPaws | Plan your furry convention";
    const description =
      "ConPaws is an offline furry convention schedule app for iOS and Android. Import a schedule, star events, set reminders and join the beta waitlist.";
    expect(rootMetadata.title).toEqual({
      default: title,
      template: "%s · ConPaws",
    });
    expect(meta.title).toEqual({ absolute: title });
    expect(meta.description).toBe(description);
    expect(meta.keywords).toEqual([
      "furry convention app",
      "offline convention schedule",
      "Sched and .ics import",
    ]);
    expect(meta.alternates?.canonical).toBe("/");
    expect(meta.openGraph).toEqual({
      type: "website",
      siteName: "ConPaws",
      title,
      description,
      url: "/",
      locale: "en",
      images: card("/og/home.png"),
    });
    expect(meta.twitter).toEqual({
      card: "summary_large_image",
      title,
      description:
        "Plan your furry convention offline with ConPaws. Join the beta waitlist for iOS and Android.",
      images: card("/og/home.png"),
    });
  });

  it.each(prefixedLocales())(
    "uses %s copy and the shared image in both localized cards",
    async (locale) => {
      const meta = await generateLocaleMetadata({
        params: Promise.resolve({ locale }),
        searchParams: Promise.resolve({}),
      });
      const { meta: copy } = getMessages(locale);
      expect(meta.title).toEqual({ absolute: copy.title });
      expect(meta.description).toBe(copy.description);
      expect(meta.keywords).toEqual(copy.keywords);
      expect(meta.alternates?.canonical).toBe(localeHref(locale));
      expect(meta.openGraph).toMatchObject({
        title: copy.title,
        description: copy.description,
        url: localeHref(locale),
        locale,
        images: card("/og/home.png", copy.ogImageAlt),
      });
      expect(meta.twitter).toMatchObject({
        card: "summary_large_image",
        title: copy.title,
        description: copy.descriptionShort,
        images: card("/og/home.png", copy.ogImageAlt),
      });
    },
  );
});

describe("section social cards", () => {
  it("keeps /og.png for pages without their own card", () => {
    expect(socialImagePath("/design-system")).toBe(OG_IMAGE_PATH);
    const metadata = pageMetadata({
      path: "/design-system",
      title: "Design system",
      description: "Colors and type.",
    });
    expect(metadata.openGraph).toMatchObject({ images: card("/og.png") });
    expect(metadata.twitter).toMatchObject({
      card: "summary_large_image",
      images: card("/og.png"),
    });
    expect(metadata.alternates).toEqual({ canonical: "/design-system" });
  });

  it("uses the how card for the hub and every role page", () => {
    const hub = howHubMetadata("en");
    expect(hub.alternates).toMatchObject({
      canonical: "/how",
      languages: { en: "/how", "x-default": "/how" },
    });
    expect(hub.openGraph).toMatchObject({
      url: "/how",
      images: card("/og/how.png"),
    });
    expect(hub.twitter).toMatchObject({ images: card("/og/how.png") });
    for (const slug of ROLE_SLUGS) {
      const page = howRoleMetadata("en", slug);
      expect(page.alternates?.canonical).toBe(`/how/${slug}`);
      expect(page.openGraph).toMatchObject({ images: card("/og/how.png") });
      expect(page.twitter).toMatchObject({ images: card("/og/how.png") });
    }

    const role = howRoleMetadata("ja", "attendees");
    expect(role.alternates).toMatchObject({
      canonical: "/ja/how/attendees",
      languages: { ja: "/ja/how/attendees", en: "/how/attendees" },
    });
    expect(role.openGraph).toMatchObject({
      url: "/ja/how/attendees",
      images: card("/og/how.png", getMessages("ja").meta.ogImageAlt),
    });
  });

  it("uses the schedules card for the index and a per-slug card for a convention", () => {
    const index = catalogIndexMetadata("en");
    expect(index.alternates?.canonical).toBe("/c");
    expect(index.alternates?.languages).toMatchObject({
      en: "/c",
      "x-default": "/c",
    });
    expect(index.openGraph).toMatchObject({
      images: card("/og/schedules.png"),
    });
    expect(index.twitter).toMatchObject({
      card: "summary_large_image",
      images: card("/og/schedules.png"),
    });

    const fetch = vi.spyOn(globalThis, "fetch");
    try {
      const named = pageMetadata({
        path: "/c/not-generated",
        title: "Not Generated",
        description: "A published convention schedule.",
        translated: true,
      });
      expect(fetch).not.toHaveBeenCalled();
      expect(named.openGraph).toMatchObject({
        url: "/c/not-generated",
        images: card("/og/schedules.png"),
      });
      expect(named.twitter).toMatchObject({
        images: card("/og/schedules.png"),
      });
      expect(conventionCardPath("not-generated")).toBe("/og/schedules.png");
      expect(conventionCardPath("river-city", ["river-city"])).toBe(
        "/og/c/river-city.png",
      );
    } finally {
      fetch.mockRestore();
    }
  });

  it("uses the company card on English-only legal, support, and updates pages", () => {
    for (const path of ["/privacy", "/terms", "/support"] as const) {
      const metadata = pageMetadata({
        path,
        title: path,
        description: `${path} description`,
      });
      expect(metadata.alternates).toEqual({ canonical: path });
      expect(metadata.alternates?.languages).toBeUndefined();
      expect(metadata.openGraph).toMatchObject({
        url: path,
        images: card("/og/company.png"),
      });
      expect(metadata.twitter).toMatchObject({
        images: card("/og/company.png"),
      });
    }

    expect(updatesMetadata.openGraph).toMatchObject({
      url: "/updates",
      images: card("/og/company.png"),
    });
    expect(updatesMetadata.alternates).toEqual({ canonical: "/updates" });
  });
});

describe("convention schedule metadata", () => {
  it.each([
    ["complete", "Test Conのスケジュール"],
    ["not-released", "Test Con"],
  ])("describes a %s schedule in the page locale", async (status, title) => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      Response.json({
        convention: {
          id: "test-con",
          slug: "test-con",
          name: "Test Con",
          city: "Test City",
          region: "",
          startsOn: "2026-12-16",
          endsOn: "2026-12-17",
          timezone: "America/Chicago",
          venue: "",
          scheduleStatus: status,
          revision: 1,
        },
      }),
    );
    try {
      const metadata = await generateConventionMetadata({
        params: Promise.resolve({ locale: "ja", slug: "test-con" }),
      });
      const { catalog } = getMessages("ja");
      const scheduleNote =
        status === "complete" ? catalog.timesNote : catalog.noSessions;
      const description = `2026-12-16 – 2026-12-17 · Test City · ${scheduleNote}`;
      expect(metadata.title).toBe(title);
      expect(metadata.description).toBe(description);
      expect(metadata.alternates).toMatchObject({
        canonical: "/ja/c/test-con",
        languages: { ja: "/ja/c/test-con", en: "/c/test-con" },
      });
      expect(metadata.openGraph).toMatchObject({
        title: `${title} · ConPaws`,
        description,
        url: "/ja/c/test-con",
        images: card("/og/schedules.png", getMessages("ja").meta.ogImageAlt),
      });
      expect(metadata.twitter).toMatchObject({
        title: `${title} · ConPaws`,
        description,
        card: "summary_large_image",
        images: card("/og/schedules.png", getMessages("ja").meta.ogImageAlt),
      });
    } finally {
      fetch.mockRestore();
    }
  });
});
