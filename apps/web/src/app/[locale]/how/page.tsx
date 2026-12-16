import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HowHub, howHubMetadata } from "@/components/how-guide";
import { getMessages } from "@/i18n";
import { isLocale, type Locale } from "@/i18n/config";
import { prefixedLocales } from "@/i18n/routing";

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
  return howHubMetadata(locale);
}

export default async function LocaleHowPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <HowHub locale={locale} messages={getMessages(locale)} />;
}
