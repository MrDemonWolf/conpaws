import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublishedConvention } from "@/components/public-schedule";
import { isLocale } from "@/i18n/config";
import { prefixedLocales } from "@/i18n/routing";
import { catalogConventionMetadata } from "@/lib/catalog-metadata";

export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  return catalogConventionMetadata(locale, slug);
}

export default async function LocaleCatalogConventionPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  // Slugs stay dynamic. English still has no prefix, so /en/c/{slug} is a 404.
  if (!isLocale(locale) || !prefixedLocales().includes(locale)) notFound();
  return <PublishedConvention locale={locale} slug={slug} />;
}
