import Link from "next/link";

import { UPDATES_LABEL } from "@/content/changelog";
import { pausedMode } from "@/content/launch";
import type { Messages } from "@/i18n";
import type { Locale } from "@/i18n/config";

const footerLink =
  "inline-flex min-h-11 min-w-11 items-center justify-center text-foreground transition-colors hover:text-[var(--brand-ink,var(--foreground))]";

/** The single footer used by every normal website page. */
export function SiteFooter({
  messages,
  locale,
}: {
  messages: Messages;
  locale: Locale;
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="relative z-content mt-auto border-border border-t pt-8 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
        <p>
          {messages.footer.copyright.replace("{year}", String(year))}{" "}
          <a
            href="https://www.mrdemonwolf.com"
            rel="noopener"
            className="text-foreground underline underline-offset-2 hover:decoration-2"
          >
            {messages.footer.company}
          </a>
        </p>
        {/* Keep links at least 44px tall while avoiding extra footer height. */}
        {!pausedMode && (
          <nav
            aria-label={messages.nav.footerLabel}
            className="flex flex-wrap gap-x-5 font-medium"
          >
            <a href="/updates" className={footerLink}>
              {UPDATES_LABEL[locale]}
            </a>
            <Link href="/design-system" className={footerLink}>
              {messages.footer.designSystem}
            </Link>
            <a href="/support" className={footerLink}>
              {messages.footer.support}
            </a>
            <a href="/privacy" className={footerLink}>
              {messages.footer.privacy}
            </a>
            <a href="/terms" className={footerLink}>
              {messages.footer.terms}
            </a>
          </nav>
        )}
      </div>
    </footer>
  );
}
