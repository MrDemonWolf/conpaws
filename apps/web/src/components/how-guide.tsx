import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { ROLE_SLUGS, type RoleSlug } from "@/content/roles";
import { getMessages, type Messages } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { localeHref } from "@/i18n/routing";
import { pageMetadata } from "@/lib/root-metadata";

export function howHubMetadata(locale: Locale): Metadata {
  const messages = getMessages(locale);
  return pageMetadata({
    path: "/how",
    title: messages.nav.how,
    description: messages.roles.blurb,
    locale,
    translated: true,
  });
}

export function howRoleMetadata(locale: Locale, slug: RoleSlug): Metadata {
  const messages = getMessages(locale);
  const copy = messages.roles.items[ROLE_SLUGS.indexOf(slug)];
  return pageMetadata({
    path: `/how/${slug}`,
    title: copy?.title ?? messages.nav.how,
    description: copy?.lede ?? messages.roles.blurb,
    locale,
    translated: true,
  });
}

export function HowHub({
  locale,
  messages,
}: {
  locale: Locale;
  messages: Messages;
}) {
  return (
    <PageShell locale={locale} messages={messages} path="/how" board>
      <section className="py-12">
        <h1 className="max-w-[16ch] text-balance font-bold text-[clamp(2.4rem,6vw,4.25rem)] leading-[0.98] tracking-[-0.03em]">
          {messages.roles.hubTitle}
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg text-muted-foreground leading-relaxed">
          {messages.roles.hubBody}
        </p>
        <ul className="role-board">
          {ROLE_SLUGS.map((slug, index) => {
            const copy = messages.roles.items[index];
            if (!copy) return null;
            return (
              <li key={slug}>
                <a href={localeHref(locale, `/how/${slug}`)}>
                  <h2>{copy.title}</h2>
                  <p>{copy.summary}</p>
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    </PageShell>
  );
}

export function HowRole({
  locale,
  messages,
  slug,
}: {
  locale: Locale;
  messages: Messages;
  slug: RoleSlug;
}) {
  const index = ROLE_SLUGS.indexOf(slug);
  const copy = messages.roles.items[index];
  if (!copy) return null;

  return (
    <PageShell locale={locale} messages={messages} path={`/how/${slug}`} board>
      <article className="py-12">
        <a
          href={localeHref(locale, "/how")}
          className="inline-flex min-h-11 items-center font-bold text-foreground underline decoration-2 underline-offset-4"
        >
          {messages.roles.back}
        </a>
        <h1 className="mt-6 max-w-[16ch] text-balance font-bold text-[clamp(2.4rem,6vw,4.25rem)] leading-[0.98] tracking-[-0.03em]">
          {copy.title}
        </h1>
        <p className="mt-5 max-w-[65ch] text-lg leading-relaxed">{copy.lede}</p>
        <div className="role-steps">
          {copy.steps.map((step) => (
            <section key={step.title}>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
            </section>
          ))}
        </div>
        <p className="role-limit">{copy.limit}</p>
        <h2 className="mt-12 font-bold text-2xl tracking-tight">
          {messages.roles.related}
        </h2>
        <ul className="role-board">
          {ROLE_SLUGS.map((other, otherIndex) => {
            if (other === slug) return null;
            const related = messages.roles.items[otherIndex];
            if (!related) return null;
            return (
              <li key={other}>
                <a href={localeHref(locale, `/how/${other}`)}>
                  <h3>{related.title}</h3>
                  <p>{related.summary}</p>
                </a>
              </li>
            );
          })}
        </ul>
        <a
          href={`${localeHref(locale)}#waitlist`}
          className="mt-10 inline-flex min-h-12 items-center rounded-xl border-2 border-ring bg-primary px-6 font-bold text-primary-foreground"
        >
          {messages.roles.waitlistCta}
        </a>
      </article>
    </PageShell>
  );
}
