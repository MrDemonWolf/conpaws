import type { Metadata } from "next";
import { getMessages } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { readPublishedConvention } from "@/lib/public-catalog";
import { pageMetadata } from "@/lib/root-metadata";

export function catalogIndexMetadata(locale: Locale): Metadata {
  const messages = getMessages(locale);
  return pageMetadata({
    path: "/c",
    title: messages.catalog.indexTitle,
    description: messages.meta.scheduleIndexDescription,
    locale,
    translated: true,
  });
}

export async function catalogConventionMetadata(
  locale: Locale,
  slug: string,
): Promise<Metadata> {
  const messages = getMessages(locale);
  const result = await readPublishedConvention(slug);
  const path = `/c/${slug}`;

  if (!result.ok) {
    const missing = result.status === 404;
    return pageMetadata({
      path,
      title: missing ? messages.notFound.title : messages.catalog.indexTitle,
      description: missing
        ? messages.notFound.description
        : messages.catalog.unavailable,
      locale,
    });
  }

  const { name, startsOn, endsOn, city, region, scheduleStatus } = result.data;
  const dates = startsOn === endsOn ? startsOn : `${startsOn} – ${endsOn}`;
  const place = [city, region].filter(Boolean).join(", ");
  const description = [
    dates,
    place,
    scheduleStatus === "not-released"
      ? messages.catalog.noSessions
      : messages.catalog.timesNote,
  ]
    .filter(Boolean)
    .join(" · ");

  return pageMetadata({
    path,
    title:
      scheduleStatus === "not-released"
        ? name
        : messages.meta.scheduleTitle.replace("{name}", () => name),
    description,
    locale,
    translated: true,
  });
}
