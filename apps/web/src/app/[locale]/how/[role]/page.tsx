import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HowRole, howRoleMetadata } from "@/components/how-guide";
import { isRoleSlug, ROLE_SLUGS } from "@/content/roles";
import { getMessages } from "@/i18n";
import { isLocale, type Locale } from "@/i18n/config";
import { prefixedLocales } from "@/i18n/routing";

export const dynamicParams = false;

export function generateStaticParams(): { locale: Locale; role: string }[] {
  return prefixedLocales().flatMap((locale) =>
    ROLE_SLUGS.map((role) => ({ locale, role })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; role: string }>;
}): Promise<Metadata> {
  const { locale, role } = await params;
  if (!isLocale(locale) || !isRoleSlug(role)) return {};
  return howRoleMetadata(locale, role);
}

export default async function LocaleHowRolePage({
  params,
}: {
  params: Promise<{ locale: string; role: string }>;
}) {
  const { locale, role } = await params;
  if (!isLocale(locale) || !isRoleSlug(role)) notFound();
  return <HowRole locale={locale} messages={getMessages(locale)} slug={role} />;
}
