import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublishedConvention } from "@/components/public-schedule";
import { isLocale } from "@/i18n/config";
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
  if (!isLocale(locale)) notFound();
  return <PublishedConvention locale={locale} slug={slug} />;
}
