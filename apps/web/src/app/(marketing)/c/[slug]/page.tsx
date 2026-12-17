import type { Metadata } from "next";
import { PublishedConvention } from "@/components/public-schedule";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { catalogConventionMetadata } from "@/lib/catalog-metadata";

export const revalidate = 30;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return catalogConventionMetadata(DEFAULT_LOCALE, slug);
}

export default async function CatalogConventionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublishedConvention locale={DEFAULT_LOCALE} slug={slug} />;
}
