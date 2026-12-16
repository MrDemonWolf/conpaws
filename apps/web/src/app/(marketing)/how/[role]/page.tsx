import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HowRole, howRoleMetadata } from "@/components/how-guide";
import { isRoleSlug, ROLE_SLUGS } from "@/content/roles";
import { getMessages } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";

export const dynamicParams = false;

export function generateStaticParams(): { role: string }[] {
  return ROLE_SLUGS.map((role) => ({ role }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ role: string }>;
}): Promise<Metadata> {
  const { role } = await params;
  if (!isRoleSlug(role)) return {};
  return howRoleMetadata(DEFAULT_LOCALE, role);
}

export default async function HowRolePage({
  params,
}: {
  params: Promise<{ role: string }>;
}) {
  const { role } = await params;
  if (!isRoleSlug(role)) notFound();
  return (
    <HowRole
      locale={DEFAULT_LOCALE}
      messages={getMessages(DEFAULT_LOCALE)}
      slug={role}
    />
  );
}
