import type { Metadata } from "next";
import { ScheduleIndex } from "@/components/public-schedule";
import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { catalogIndexMetadata } from "@/lib/catalog-metadata";
import { readPublishedConventions } from "@/lib/public-catalog";

export const revalidate = 30;

export function generateMetadata(): Metadata {
  return catalogIndexMetadata(DEFAULT_LOCALE);
}

export default async function CatalogIndexPage() {
  const result = await readPublishedConventions();
  return (
    <ScheduleIndex
      locale={DEFAULT_LOCALE}
      messages={getMessages(DEFAULT_LOCALE)}
      conventions={result.ok ? result.data : []}
      unavailable={!result.ok}
    />
  );
}
