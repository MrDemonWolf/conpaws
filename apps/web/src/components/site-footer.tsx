import { CompassPaw } from "@conpaws/ui/components/compass-paw";
import Link from "next/link";
import type { ReactNode } from "react";

import { UPDATES_LABEL } from "@/content/changelog";
import { pausedMode } from "@/content/launch";
import { ROLE_SLUGS } from "@/content/roles";
import type { Messages } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { localeHref } from "@/i18n/routing";

const columnLink =
  "inline-flex min-h-11 items-center text-foreground underline-offset-4 transition-colors hover:text-[var(--brand-ink,var(--foreground))] hover:underline";

function FooterColumn({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <nav aria-label={title} className="flex flex-col">
      <h2 className="mb-1 text-sm font-semibold text-foreground">{title}</h2>
      {children}
    </nav>
  );
}

/** The single footer used by every normal website page. */
export function SiteFooter({
  messages,
  locale,
}: {
  messages: Messages;
  locale: Locale;
}) {
  const year = new Date().getFullYear();
  const home = localeHref(locale);
  const page = (path: string) => localeHref(locale, path);
  const anchor = (id: string) => `${home}#${id}`;

  return (
    <footer className="relative z-content mt-auto pt-10 pb-2">
      <div className="flex items-start gap-4">
        <a
          href={home}
          className="inline-flex min-h-11 min-w-11 items-center"
          aria-label="ConPaws"
        >
          <CompassPaw className="size-10 text-foreground" />
        </a>
        <div className="min-w-0 pt-1">
          <p className="font-bold text-lg tracking-tight">ConPaws</p>
          <p className="mt-1 max-w-[42ch] text-muted-foreground text-sm leading-relaxed">
            {messages.hero.body}
          </p>
        </div>
      </div>
      {!pausedMode && (
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
          <FooterColumn title={messages.footer.product}>
            <a className={columnLink} href={page("/how")}>
              {messages.nav.how}
            </a>
            <a className={columnLink} href={page("/c")}>
              {messages.nav.schedules}
            </a>
            <a className={columnLink} href={anchor("inside")}>
              {messages.nav.inside}
            </a>
            <a className={columnLink} href={anchor("features")}>
              {messages.nav.features}
            </a>
            <a className={columnLink} href={anchor("faq")}>
              {messages.nav.faq}
            </a>
          </FooterColumn>
          <FooterColumn title={messages.roles.title}>
            {ROLE_SLUGS.map((slug, index) => {
              const copy = messages.roles.items[index];
              if (!copy) return null;
              return (
                <a
                  key={slug}
                  className={columnLink}
                  href={page(`/how/${slug}`)}
                >
                  {copy.title}
                </a>
              );
            })}
          </FooterColumn>
          <FooterColumn title={messages.footer.organization}>
            <a className={columnLink} href="/updates">
              {UPDATES_LABEL[locale]}
            </a>
            <a className={columnLink} href="/support">
              {messages.footer.support}
            </a>
            <Link className={columnLink} href="/design-system">
              {messages.footer.designSystem}
            </Link>
          </FooterColumn>
        </div>
      )}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-2 text-sm text-muted-foreground">
        <p>
          {messages.footer.copyright.replace("{year}", String(year))}{" "}
          <a
            href="https://www.mrdemonwolf.com"
            rel="noopener"
            className="inline-flex min-h-11 items-center text-foreground underline underline-offset-2 hover:decoration-2"
          >
            {messages.footer.company}
          </a>
        </p>
        {!pausedMode && (
          <nav
            aria-label={messages.nav.footerLabel}
            className="flex flex-wrap gap-x-5 font-medium"
          >
            <a className={columnLink} href="/privacy">
              {messages.footer.privacy}
            </a>
            <a className={columnLink} href="/terms">
              {messages.footer.terms}
            </a>
          </nav>
        )}
      </div>
    </footer>
  );
}
