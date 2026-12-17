import type { Metadata } from "next";
import { PublishedScheduleIndex } from "@/components/public-schedule";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { catalogIndexMetadata } from "@/lib/catalog-metadata";

export const revalidate = 30;

export function generateMetadata(): Metadata {
  return catalogIndexMetadata(DEFAULT_LOCALE);
}

export default function CatalogIndexPage() {
  return <PublishedScheduleIndex locale={DEFAULT_LOCALE} />;
}
