import type { Metadata } from "next";

import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { languageAlternates, localeHref } from "@/i18n/routing";
import { GENERATED_CONVENTION_CARDS } from "@/lib/og-cards";
import { SITE_URL } from "@/lib/site";

/** Default card. Home and section pages name a more specific static file. */
export const OG_IMAGE_PATH = "/og.png";

const OG_IMAGE_WIDTH = 1200;
const OG_IMAGE_HEIGHT = 630;

const COMPANY_OG_PATHS = new Set([
  "/privacy",
  "/terms",
  "/support",
  "/updates",
]);

/**
 * Static social card for a public path.
 *
 * The files are written ahead of time. This only names the URL: it does not
 * read the catalog, and it does not render an image on the request path.
 * A convention uses its own card only after the generator has written that
 * file. Otherwise it uses the schedules card, which is always on disk.
 */
export function conventionCardPath(
  slug: string,
  generated: readonly string[] = GENERATED_CONVENTION_CARDS,
): string {
  return generated.includes(slug) ? `/og/c/${slug}.png` : "/og/schedules.png";
}

export function socialImagePath(path: string): string {
  if (path === "/" || path === "") return "/og/home.png";
  if (path === "/how" || path.startsWith("/how/")) return "/og/how.png";
  if (path === "/c") return "/og/schedules.png";
  const convention = /^\/c\/([^/]+)$/.exec(path);
  const slug = convention?.[1];
  if (slug) return conventionCardPath(slug);
  if (COMPANY_OG_PATHS.has(path)) return "/og/company.png";
  return OG_IMAGE_PATH;
}

function socialImage(url: string, alt: string) {
  return { url, width: OG_IMAGE_WIDTH, height: OG_IMAGE_HEIGHT, alt };
}

function socialMetadata(
  locale: Locale,
  path: string,
  title: string,
  description: string,
  descriptionShort = description,
  imagePath = OG_IMAGE_PATH,
): Pick<Metadata, "openGraph" | "twitter"> {
  const alt = getMessages(locale).meta.ogImageAlt;
  return {
    openGraph: {
      type: "website",
      siteName: "ConPaws",
      title,
      description,
      url: path,
      locale,
      images: [socialImage(imagePath, alt)],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: descriptionShort,
      images: [socialImage(imagePath, alt)],
    },
  };
}

const { meta } = getMessages(DEFAULT_LOCALE);

export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: meta.title, template: meta.titleTemplate },
  description: meta.description,
  ...socialMetadata(
    DEFAULT_LOCALE,
    "/",
    meta.title,
    meta.description,
    meta.descriptionShort,
  ),
};

export function pageMetadata({
  path,
  title,
  description,
  locale = DEFAULT_LOCALE,
  translated = false,
}: {
  path: string;
  title: string;
  description: string;
  locale?: Locale;
  translated?: boolean;
}): Metadata {
  const canonical = localeHref(locale, path);
  // Next resolves document, Open Graph and Twitter title templates separately.
  const socialTitle = meta.titleTemplate.replace("%s", () => title);
  return {
    title,
    description,
    alternates: {
      canonical,
      ...(translated ? { languages: languageAlternates(path) } : {}),
    },
    ...socialMetadata(
      locale,
      canonical,
      socialTitle,
      description,
      description,
      socialImagePath(path),
    ),
  };
}

export function homePageMetadata(locale: Locale): Metadata {
  const { meta } = getMessages(locale);
  const path = localeHref(locale);
  return {
    title: { absolute: meta.title },
    description: meta.description,
    keywords: meta.keywords,
    alternates: { canonical: path, languages: languageAlternates() },
    ...socialMetadata(
      locale,
      path,
      meta.title,
      meta.description,
      meta.descriptionShort,
      socialImagePath("/"),
    ),
  };
}
