import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublishedScheduleIndex } from "@/components/public-schedule";
import { isLocale, type Locale } from "@/i18n/config";
import { prefixedLocales } from "@/i18n/routing";
import { catalogIndexMetadata } from "@/lib/catalog-metadata";

export const revalidate = 30;

// English stays at /c. A prefixed /en/c would be a second copy of that page.
export const dynamicParams = false;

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
  if (!isLocale(locale) || !prefixedLocales().includes(locale)) notFound();
  return <PublishedScheduleIndex locale={locale} />;
}
