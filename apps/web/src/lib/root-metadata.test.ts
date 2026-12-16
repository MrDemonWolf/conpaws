import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { generateMetadata as generateEnglishMetadata } from "@/app/(marketing)/page";
import { generateMetadata as generateConventionMetadata } from "@/app/[locale]/c/[slug]/page";
import { generateMetadata as generateLocaleMetadata } from "@/app/[locale]/page";
import { getMessages } from "@/i18n";
import { localeHref, prefixedLocales } from "@/i18n/routing";
import { OG_IMAGE_PATH, rootMetadata } from "@/lib/root-metadata";

describe("home metadata", () => {
  it("uses the existing 1200 × 630 social image", () => {
    const png = readFileSync(new URL("../../public/og.png", import.meta.url));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(OG_IMAGE_PATH).toBe("/og.png");
    expect(rootMetadata.openGraph?.images).toEqual([
      { url: "/og.png", width: 1200, height: 630, alt: "ConPaws" },
    ]);
    expect(rootMetadata.twitter?.images).toEqual([
      { url: "/og.png", alt: "ConPaws" },
    ]);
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
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "ConPaws" }],
    });
    expect(meta.twitter).toEqual({
      card: "summary_large_image",
      title,
      description:
        "Plan your furry convention offline with ConPaws. Join the beta waitlist for iOS and Android.",
      images: [{ url: "/og.png", alt: "ConPaws" }],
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
        images: [
          {
            url: OG_IMAGE_PATH,
            width: 1200,
            height: 630,
            alt: copy.ogImageAlt,
          },
        ],
      });
      expect(meta.twitter).toMatchObject({
        card: "summary_large_image",
        title: copy.title,
        description: copy.descriptionShort,
        images: [{ url: OG_IMAGE_PATH, alt: copy.ogImageAlt }],
      });
    },
  );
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
        images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630 }],
      });
      expect(metadata.twitter).toMatchObject({
        title: `${title} · ConPaws`,
        description,
        card: "summary_large_image",
        images: [{ url: OG_IMAGE_PATH }],
      });
    } finally {
      fetch.mockRestore();
    }
  });
});
