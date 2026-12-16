import { LOCALES, type Locale } from "@/i18n/config";
import { localeHref, publishedLocales } from "@/i18n/routing";
import styles from "./site-header.module.css";

/**
 * Keep the globe and native language names usable before hydration and
 * without JavaScript. LocaleDetect uses data-lang-menu and data-locale for
 * dismissal and recording the visitor's explicit choice.
 */
export function LanguageSwitcher({
  current,
  label,
  path = "",
}: {
  current: Locale;
  label: string;
  /** Stay on this path when the visitor changes language. Empty means home. */
  path?: string;
}) {
  const active =
    LOCALES.find((locale) => locale.code === current) ?? LOCALES[0];
  const title = `${label}: ${active.nativeName}`;
  // A configured locale without a published catalog has no route.
  const published = new Set(publishedLocales());

  return (
    <details data-lang-menu>
      <summary className={styles.preference} aria-label={title} title={title}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18" />
        </svg>
      </summary>
      <nav aria-label={label} className={styles.languages}>
        {LOCALES.filter(({ code }) => published.has(code)).map(
          ({ code, nativeName }) => (
            <a
              key={code}
              href={localeHref(code, path)}
              hrefLang={code}
              lang={code}
              data-locale={code}
              aria-current={code === current ? "true" : undefined}
            >
              {nativeName}
            </a>
          ),
        )}
      </nav>
    </details>
  );
}
