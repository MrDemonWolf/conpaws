import { CompassPaw } from "@conpaws/ui/components/compass-paw";
import { AppPreview, type AppPreviewScreen } from "@/components/app-preview";
import { FaqSection } from "@/components/faq";
import { JsonLd } from "@/components/json-ld";
import { LandingHero } from "@/components/landing-hero";
import { Reveal } from "@/components/reveal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Waitlist } from "@/components/waitlist";
import { LINEUP, STEPS } from "@/content/landing";
import { LAUNCH, type LaunchConfig } from "@/content/launch";
import { ROLE_SLUGS } from "@/content/roles";
import type { Messages } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { localeHref } from "@/i18n/routing";
import {
  faqPageNode,
  graph,
  softwareApplicationNode,
} from "@/lib/structured-data";

/**
 * The pre-release landing page, styled as a convention program guide — the
 * product is a schedule app, so the whole page reads like one. Everything
 * here is launch-stable: at go-live only copy changes (the waitlist flag,
 * store links when they exist), never structure.
 *
 * The interactive schedule and the gallery use fictional events.
 *
 * Copy comes from the locale catalog (`src/i18n/messages/*.json`). What stays
 * in `content/landing.ts` is the part that is structure rather than language:
 * the decorative programme times, the `tag` union that drives badge styling,
 * and the step numbers. Those are zipped with the
 * translated titles and bodies by index, so the two files must keep the same
 * number of entries — a mismatch is a missing row, not a crash.
 */

function SectionHeading({ title, blurb }: { title: string; blurb?: string }) {
  return (
    <div className="max-w-[560px]">
      <h2 className="text-balance font-bold text-[clamp(32px,4vw,44px)] leading-[1.15] tracking-[-0.02em]">
        {title}
      </h2>
      {blurb ? (
        <p className="mt-4 text-base text-muted-foreground leading-relaxed sm:text-lg">
          {blurb}
        </p>
      ) : null}
    </div>
  );
}

export function Landing({
  locale,
  messages,
  launch = LAUNCH,
}: {
  locale: Locale;
  messages: Messages;
  launch?: LaunchConfig;
}) {
  const live = launch.mode === "live";
  const action = live
    ? (messages.steps.items[0]?.title ?? messages.waitlist.title)
    : messages.nav.joinWaitlist;
  const screens: AppPreviewScreen[] = [
    {
      id: "browse",
      title: messages.showcase.browseTitle,
      description: messages.showcase.browseDescription,
    },
    {
      id: "plan",
      title: messages.showcase.planTitle,
      description: messages.showcase.planDescription,
    },
    {
      id: "reminders",
      title: messages.showcase.remindersTitle,
      description: messages.showcase.remindersDescription,
    },
  ];

  return (
    // No `lang` here any more. It used to be set on this <div> because the
    // single root layout could not see the locale, which left <html lang="en">
    // on all 23 languages -- and that is the attribute browsers use to offer a
    // translation and Google reads as a language signal. `app/[locale]/layout.tsx`
    // is a second root layout and sets it properly; see components/document.tsx.
    // A wrapper, not <main>: <main> used to contain the header nav and the
    // footer, which makes the footer not a contentinfo landmark and leaves the
    // page with no banner landmark at all -- so landmark navigation offered
    // exactly one destination, "main", on every page.
    <div className="con-board flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only rounded-lg bg-primary px-4 py-2 font-tech text-primary-foreground text-[12px] uppercase tracking-[0.18em] focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-skip"
      >
        {messages.nav.skipToContent}
      </a>
      <SiteHeader
        locale={locale}
        messages={messages}
        homePage
        path=""
        showWaitlist={launch.mode === "waitlist"}
      />
      <div className="landing-page relative z-content isolate flex flex-1 flex-col overflow-x-clip pb-16 sm:pb-20">
        <main
          id="main"
          className="marketing-shell mx-auto w-full max-w-[1120px] flex-1"
        >
          <LandingHero
            locale={locale}
            messages={messages}
            action={action}
            platforms={live ? "iOS · Android" : messages.hero.platforms}
          />

          <Reveal>
            <section id="roles" className="relative z-content mt-16 sm:mt-20">
              <SectionHeading
                title={messages.roles.title}
                blurb={messages.roles.blurb}
              />
              <ul className="role-board">
                {ROLE_SLUGS.map((slug, index) => {
                  const copy = messages.roles.items[index];
                  if (!copy) return null;
                  return (
                    <li key={slug}>
                      <a href={localeHref(locale, `/how/${slug}`)}>
                        <h3>{copy.title}</h3>
                        <p>{copy.summary}</p>
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          </Reveal>

          {/* ---- a look inside ---- */}
          <Reveal>
            <section id="inside" className="relative z-content mt-10 sm:mt-14">
              <SectionHeading
                title={messages.inside.title}
                blurb={messages.inside.blurb}
              />
              <div className="mt-8 sm:mt-10">
                <AppPreview
                  screens={screens}
                  label={messages.showcase.label}
                  note={messages.showcase.note}
                />
              </div>
            </section>
          </Reveal>

          {/* ---- feature lineup ---- */}
          <Reveal>
            <section
              id="features"
              className="relative z-content mt-16 sm:mt-20"
            >
              <div className="flex items-end justify-between gap-6">
                <SectionHeading title={messages.lineup.title} />
                <span className="mb-1 hidden font-tech text-[11px] text-muted-foreground uppercase tracking-[0.2em] sm:block">
                  {messages.lineup.dayCounter}
                </span>
              </div>

              <div className="landing-block mt-8 overflow-hidden rounded-2xl border border-border">
                {LINEUP.map((item, i) => {
                  const copy = messages.lineup.items[i];
                  if (!copy) return null;
                  return (
                    <div
                      key={item.time}
                      className={`group grid grid-cols-[max-content_minmax(0,1fr)] items-start gap-x-5 px-5 py-5 transition hover:bg-card sm:grid-cols-[max-content_minmax(0,1fr)_auto] sm:px-7 ${
                        i > 0 ? "border-border border-t" : ""
                      }`}
                    >
                      <span className="pt-0.5 font-tech text-[15px] text-[var(--brand-ink)] tracking-[0.06em]">
                        {item.time}
                      </span>
                      <div>
                        <h3 className="font-bold text-xl tracking-tight">
                          {copy.title}
                        </h3>
                        <p className="mt-1 max-w-[52ch] text-base text-muted-foreground leading-relaxed">
                          {copy.body}
                        </p>
                      </div>
                      <div className="col-start-2 mt-2 flex flex-wrap gap-2 sm:col-start-3 sm:mt-0 sm:flex-col sm:items-end">
                        <span className="rounded-[6px] border border-transparent bg-[color-mix(in_srgb,var(--primary)_18%,var(--background))] px-2 py-0.5 font-tech text-[10px] text-[var(--brand-ink)] uppercase tracking-[0.08em]">
                          {messages.lineup.tags[item.tag]}
                        </span>
                        <span className="pt-0.5 font-tech text-[10px] text-muted-foreground uppercase tracking-[0.18em]">
                          {copy.room}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </Reveal>

          {/* ---- how it works ---- */}
          <Reveal>
            <section className="relative z-content mt-16 sm:mt-20">
              <SectionHeading title={messages.steps.title} />
              <div className="mt-8 border-t border-border">
                {STEPS.map((step, i) => {
                  const copy = messages.steps.items[i];
                  if (!copy) return null;
                  return (
                    <div
                      key={step.n}
                      className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 border-b border-border py-5"
                    >
                      <span className="font-tech text-xl font-semibold leading-none text-[var(--brand-ink)]">
                        {step.n}
                      </span>
                      <div>
                        <h3 className="font-bold text-xl tracking-tight">
                          {copy.title}
                        </h3>
                        <p className="mt-1.5 max-w-[62ch] text-base text-muted-foreground leading-relaxed">
                          {copy.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </Reveal>

          <Reveal>
            <section className="relative z-content mt-16 sm:mt-20">
              <SectionHeading
                title={messages.improving.title}
                blurb={messages.improving.body}
              />
              <a
                href="/updates"
                className="mt-6 inline-flex min-h-11 items-center font-bold text-foreground underline decoration-2 underline-offset-4"
              >
                {messages.improving.link}
              </a>
            </section>
          </Reveal>

          {/* Keep the badge inside the section. Leave room for the 4px focus
              outline around full-width controls and the final status. */}
          <section
            id="waitlist"
            className="relative isolate -mx-[4px] mt-16 overflow-clip border-t border-border px-[4px] pb-[4px] sm:mt-20"
            aria-label={action}
          >
            <Waitlist
              messages={{
                ...messages.waitlist,
                title: action,
                titleAccent: "",
              }}
              launch={launch}
              headingLevel="h2"
            />
          </section>

          {/* ---- FAQ ---- */}
          <Reveal>
            <section id="faq" className="relative z-content mt-16 sm:mt-20">
              <SectionHeading title={messages.faq.title} />
              <FaqSection items={messages.faq.items} />
              {/* Derived from the same `messages.faq.items` the accordion just
              rendered, per locale. Structured data has to match the visible
              answers, and a second hardcoded copy is how it stops matching. */}
              <JsonLd
                data={graph(
                  softwareApplicationNode(locale, messages, launch),
                  faqPageNode(messages),
                )}
              />
            </section>
          </Reveal>

          {/* ---- closing CTA ---- */}
          <Reveal>
            <section className="relative z-content mt-16 sm:mt-20">
              <div className="relative overflow-hidden rounded-3xl border border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[var(--wash)] px-5 py-10 text-center sm:px-8 sm:py-16">
                <CompassPaw className="-left-10 -bottom-10 absolute h-[180px] w-[180px] rotate-[-15deg] text-primary opacity-20" />
                <CompassPaw className="-right-8 -top-12 absolute h-[160px] w-[160px] rotate-[20deg] text-primary opacity-20" />
                <h2 className="mx-auto max-w-[18ch] text-balance font-bold text-[clamp(32px,4.5vw,44px)] leading-[1.15] tracking-[-0.02em]">
                  {messages.cta.title}
                </h2>
                <p className="mx-auto mt-4 max-w-[46ch] text-lg text-muted-foreground leading-relaxed">
                  {messages.cta.body}
                </p>
                <a
                  href="#waitlist"
                  className="mt-8 inline-block max-w-full rounded-xl border-2 border-ring bg-primary px-8 py-4 font-bold text-base text-primary-foreground uppercase tracking-[0.08em] motion-safe:transition hover:brightness-110 motion-safe:active:scale-[0.99]"
                >
                  {messages.cta.button}
                </a>
              </div>
            </section>
          </Reveal>
        </main>
      </div>
      <div className="bg-[var(--wash)]">
        <div className="marketing-shell mx-auto w-full max-w-[1120px] pb-[max(24px,env(safe-area-inset-bottom))]">
          <SiteFooter messages={messages} locale={locale} />
        </div>
      </div>
    </div>
  );
}
