import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScheduleDetail, ScheduleIndex } from "@/components/public-schedule";
import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { catalogConventionMetadata } from "@/lib/catalog-metadata";
import { readPublishedConvention } from "@/lib/public-catalog";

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
  const result = await readPublishedConvention(slug);
  const messages = getMessages(DEFAULT_LOCALE);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return (
      <ScheduleIndex
        locale={DEFAULT_LOCALE}
        messages={messages}
        conventions={[]}
        unavailable
      />
    );
  }
  return (
    <ScheduleDetail
      locale={DEFAULT_LOCALE}
      messages={messages}
      convention={result.data}
    />
  );
}
