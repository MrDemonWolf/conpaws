import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScheduleIndex } from "@/components/public-schedule";
import { getMessages } from "@/i18n";
import { isLocale, type Locale } from "@/i18n/config";
import { prefixedLocales } from "@/i18n/routing";
import { catalogIndexMetadata } from "@/lib/catalog-metadata";
import { readPublishedConventions } from "@/lib/public-catalog";

export const revalidate = 30;

export function generateStaticParams(): { locale: Locale }[] {
  return prefixedLocales().map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return catalogIndexMetadata(locale);
}

export default async function LocaleCatalogIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const result = await readPublishedConventions();
  return (
    <ScheduleIndex
      locale={locale}
      messages={getMessages(locale)}
      conventions={result.ok ? result.data : []}
      unavailable={!result.ok}
    />
  );
}
