import { cn } from "@conpaws/ui/lib/utils";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import type { Messages } from "@/i18n";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";

/**
 * Shared chrome for pages that use the standard content shell. The landing
 * page uses the same SiteHeader and SiteFooter around its custom layout.
 */
export function PageShell({
  locale = DEFAULT_LOCALE,
  messages,
  navAside,
  narrow = false,
  path = "",
  board = false,
  englishDocument = false,
  children,
}: {
  locale?: Locale;
  messages: Messages;
  /**
   * Optional page-specific marker above the page content.
   */
  navAside?: ReactNode;
  /** Legal pages read as prose and use a 760px measure, not the 1120px grid. */
  narrow?: boolean;
  /** Current path so the language menu stays on this page. */
  path?: string;
  /** Marketing board palette. Legal pages leave this off. */
  board?: boolean;
  /**
   * The 404 is English even when the URL starts with a locale. Mark the whole
   * shell, including the skip link, header, and footer, and tell the locale
   * script not to relabel the document from the URL.
   */
  englishDocument?: boolean;
  children: ReactNode;
}) {
  return (
    // See landing.tsx: <main> wrapping the header and footer left the page with
    // no banner landmark and no contentinfo, so landmark navigation offered
    // only "main" -- on the legal pages and the 404 as well.
    // lang covers the header and footer. A content-only lang left the English
    // 404 chrome in the URL language.
    <div
      lang={locale}
      data-english-404={englishDocument ? "" : undefined}
      className={cn("flex min-h-dvh flex-col", board && "con-board")}
    >
      <a
        href="#main"
        className="sr-only rounded-lg bg-primary px-4 py-2 font-tech text-primary-foreground text-[12px] uppercase tracking-[0.18em] focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-skip focus:inline-flex focus:min-h-11 focus:min-w-11 focus:items-center"
      >
        {messages.nav.skipToContent}
      </a>
      <SiteHeader locale={locale} messages={messages} path={path} />
      <div className="marketing-shell relative z-content isolate mx-auto flex w-full max-w-[1120px] flex-1 flex-col">
        <main
          id="main"
          className={cn("w-full flex-1", narrow && "mx-auto max-w-[760px]")}
        >
          {navAside ? <div className="pt-6">{navAside}</div> : null}
          {children}
        </main>
      </div>
      <div className={board ? "wash-panel" : undefined}>
        <div className="marketing-shell mx-auto w-full max-w-[1120px] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <SiteFooter messages={messages} locale={locale} />
        </div>
      </div>
    </div>
  );
}

/** A restrained pill for page-specific navigation markers. */
export function NavPill({ children }: { children: ReactNode }) {
  return (
    <span className="hidden rounded-full border border-border px-3 py-1 font-tech text-[11px] text-muted-foreground uppercase tracking-[0.2em] sm:inline-flex">
      {children}
    </span>
  );
}
