import type { Metadata } from "next";

import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { languageAlternates, localeHref } from "@/i18n/routing";
import { SITE_URL } from "@/lib/site";

export const OG_IMAGE_PATH = "/og.png";

function socialMetadata(
  locale: Locale,
  path: string,
  title: string,
  description: string,
  descriptionShort = description,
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
      images: [{ url: OG_IMAGE_PATH, width: 1200, height: 630, alt }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: descriptionShort,
      images: [{ url: OG_IMAGE_PATH, alt }],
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
    ...socialMetadata(locale, canonical, socialTitle, description),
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
    ),
  };
}
