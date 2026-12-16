import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScheduleDetail, ScheduleIndex } from "@/components/public-schedule";
import { getMessages } from "@/i18n";
import { isLocale } from "@/i18n/config";
import { catalogConventionMetadata } from "@/lib/catalog-metadata";
import { readPublishedConvention } from "@/lib/public-catalog";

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
  const result = await readPublishedConvention(slug);
  const messages = getMessages(locale);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return (
      <ScheduleIndex
        locale={locale}
        messages={messages}
        conventions={[]}
        unavailable
      />
    );
  }
  return (
    <ScheduleDetail
      locale={locale}
      messages={messages}
      convention={result.data}
    />
  );
}
