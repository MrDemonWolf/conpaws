"use client";

import { env } from "@conpaws/env/web";
import { CompassPaw } from "@conpaws/ui/components/compass-paw";
import Script from "next/script";
import { useEffect, useId, useRef, useState } from "react";
import { LAUNCH, type LaunchConfig } from "@/content/launch";
import type { Messages } from "@/i18n";
import en from "@/i18n/messages/en.json";
import { CONSENT_COPY } from "../lib/consent";
import {
  BADGE_NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  signupFeedbackKey,
} from "../lib/signup-feedback";
import { MIN_ELAPSED_MS } from "../lib/signup-timing";
import { Badge } from "./badge";
import { limitBadgeName } from "./badge-name";

type Status = "idle" | "submitting" | "done";
type WaitlistMessages = Messages["waitlist"];

declare global {
  interface Window {
    turnstile?: { reset: (widget?: string) => void };
  }
}

function campaignValue(value: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, 120);
}

const INPUT_CLASS =
  "w-full min-h-12 rounded-xl border border-input bg-card/70 px-4 py-3 text-base transition placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function Waitlist({
  messages,
  launch = LAUNCH,
  headingLevel = "h1",
}: {
  messages: WaitlistMessages;
  launch?: LaunchConfig;
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  const nameId = useId();
  const nameCountId = `${nameId}-count`;
  const emailId = useId();
  const hpId = useId();

  const turnstileSiteKey = env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  // NEXT_PUBLIC_TURNSTILE_SITE_KEY is optional in the schema and baked at build
  // time, so a preview or self-host build can ship without it. When it is
  // missing the widget never renders, the form posts an empty token, and the
  // route answers 400 "we couldn't verify that you're human" -- an error no
  // visitor can do anything about, on every attempt. Treat it as the form being
  // shut, which is what it actually is.
  const acceptingSignups =
    env.NEXT_PUBLIC_WAITLIST_ACCEPTING_SIGNUPS === "true" &&
    Boolean(turnstileSiteKey);

  const [name, setName] = useState("");
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // The submitting control is disabled or replaced. Keep the answer in focus.
  useEffect(() => {
    if (status === "done" || errorMessage) feedbackRef.current?.focus();
  }, [status, errorMessage]);

  // Honeypot + time-to-submit: a free first gate that costs no latency and
  // catches naive bots before Turnstile is ever consulted.
  // The lazy state initializer runs once per mount, same as the old ref, and
  // is the impure read React allows. Calling Date.now() in the render body
  // is what the compiler rejects.
  const [honeypot, setHoneypot] = useState("");
  const [mountedAt] = useState(() => Date.now());
  const [canSubmit, setCanSubmit] = useState(false);

  useEffect(() => {
    const wait = Math.max(0, MIN_ELAPSED_MS - (Date.now() - mountedAt));
    const timer = window.setTimeout(() => setCanSubmit(true), wait);
    return () => window.clearTimeout(timer);
  }, [mountedAt]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !acceptingSignups ||
      !canSubmit ||
      status === "submitting" ||
      Date.now() - mountedAt < MIN_ELAPSED_MS
    ) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    // Turnstile's implicit rendering writes the token into this hidden field.
    // It is verified server-side only; a token here proves nothing on its own.
    const turnstileToken = String(form.get("cf-turnstile-response") ?? "");

    const params = new URLSearchParams(window.location.search);

    setStatus("submitting");
    setErrorMessage(null);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email,
          name: name.trim(),
          favoriteSeason: honeypot,
          elapsedMs: Date.now() - mountedAt,
          turnstileToken,
          utmSource: campaignValue(params.get("utm_source")),
          utmMedium: campaignValue(params.get("utm_medium")),
          utmCampaign: campaignValue(params.get("utm_campaign")),
        }),
      });

      if (res.ok) {
        setStatus("done");
        return;
      }
      const body = await res.json().catch(() => null);
      setErrorMessage(messages[signupFeedbackKey(res.status, body?.error)]);
    } catch {
      setErrorMessage(messages.errorRetry);
    }
    setStatus("idle");
    // A failed attempt may already have spent the single-use token.
    window.turnstile?.reset();
  }

  return (
    // On mobile, put the signup form directly after the promise so the action
    // appears before the decorative badge. Desktop keeps the badge beside it.
    <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(304px,36%)] lg:gap-x-16">
      <div className="relative z-content pt-10 md:col-start-1 md:row-start-1 md:pt-14">
        <span className="motion-safe:animate-rise inline-flex max-w-full items-center gap-2 whitespace-normal rounded-full border border-border bg-muted px-3 py-2 font-tech text-[11px] text-foreground uppercase tracking-[0.08em] sm:px-4 sm:text-[12px]">
          <span className="relative flex h-[7px] w-[7px] shrink-0">
            <span className="absolute inline-flex h-full w-full rounded-full bg-foreground opacity-40" />
            <span className="relative inline-flex h-[7px] w-[7px] rounded-full bg-foreground" />
          </span>
          {launch.mode === "live"
            ? "iOS · Android"
            : acceptingSignups
              ? messages.badgeOpen
              : messages.badgeSoon}
        </span>

        {/*
          The accent word is highlighted by splitting the headline on it rather
          than by hardcoding line breaks around it, which is what this used to
          do. Fixed <br>s only work for one word order: "schedule" lands in the
          middle in English and at the end in German, and CJK has no space to
          break on at all. Splitting on the accent keeps the emphasis wherever
          the translator put the word, and falls back to a plain headline if
          they rephrased it away.
        */}
        <Heading className="motion-safe:animate-rise mt-6 text-balance font-bold text-[clamp(36px,10vw,44px)] leading-[1.08] tracking-[-0.03em] [animation-delay:80ms] sm:text-[clamp(44px,5.5vw,64px)]">
          {(() => {
            const at = messages.title.indexOf(messages.titleAccent);
            if (at === -1 || !messages.titleAccent) return messages.title;
            return (
              <>
                {messages.title.slice(0, at)}
                <span>{messages.titleAccent}</span>
                {messages.title.slice(at + messages.titleAccent.length)}
              </>
            );
          })()}
        </Heading>

        <p className="motion-safe:animate-rise mt-6 max-w-[42ch] text-base text-muted-foreground leading-relaxed sm:text-lg [animation-delay:160ms]">
          {messages.body}
        </p>
      </div>

      <div className="relative z-content md:col-start-1 md:row-start-2">
        {launch.mode === "live" ? (
          <div className="grid max-w-[440px] gap-4 sm:grid-cols-2">
            {[
              ["App Store", launch.appStoreUrl],
              ["Google Play", launch.googlePlayUrl],
            ].map(([label, href]) =>
              href ? (
                <a
                  key={label}
                  href={href}
                  className="inline-flex min-h-14 items-center justify-center rounded-xl border-2 border-ring bg-primary px-6 py-4 font-bold text-primary-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  {label}
                </a>
              ) : (
                <span
                  key={label}
                  aria-disabled="true"
                  className="inline-flex min-h-14 items-center justify-center rounded-xl border border-border bg-card/60 px-6 py-4 font-bold text-muted-foreground"
                >
                  {label}
                  <span className="ml-2 font-tech text-[10px] uppercase tracking-[0.14em]">
                    {messages.storePreview}
                  </span>
                </span>
              ),
            )}
          </div>
        ) : status === "done" ? (
          // The form this replaces is where focus was, so without somewhere to
          // send it focus falls to <body> and a keyboard or screen-reader user
          // is dropped at the top of the document with no idea the submission
          // worked. `role="status"` announces it; `tabIndex={-1}` plus the
          // focus effect puts the caret on the answer.
          <div
            ref={feedbackRef}
            role="status"
            tabIndex={-1}
            className="max-w-[440px] rounded-2xl border border-border bg-primary/10 p-6"
          >
            <p className="font-bold text-xl">{messages.doneTitle}</p>
            <p className="mt-2 text-base text-muted-foreground leading-relaxed">
              {messages.doneBody}
            </p>
          </div>
        ) : (
          <form
            onSubmit={onSubmit}
            aria-busy={status === "submitting"}
            className="motion-safe:animate-rise max-w-[440px] [animation-delay:240ms]"
          >
            <div className="grid gap-4">
              <div>
                <label
                  htmlFor={nameId}
                  className="mb-1.5 block font-tech text-sm text-muted-foreground uppercase tracking-[0.12em]"
                >
                  {messages.nameLabel}
                </label>
                {/* The badge fills in as you type, even before signup opens. */}
                <input
                  id={nameId}
                  name="name"
                  disabled={status === "submitting"}
                  autoComplete="name"
                  placeholder={messages.namePlaceholder}
                  value={name}
                  aria-describedby={nameCountId}
                  onChange={(e) => {
                    setName(limitBadgeName(e.target.value));
                    setErrorMessage(null);
                  }}
                  onPaste={(event) => {
                    // Native maxlength can cut a pasted grapheme in half.
                    // Preserve the selection's suffix and insert whole characters.
                    event.preventDefault();
                    const input = event.currentTarget;
                    const start = input.selectionStart ?? name.length;
                    const end = input.selectionEnd ?? start;
                    const pasted = limitBadgeName(
                      event.clipboardData.getData("text/plain"),
                      BADGE_NAME_MAX_LENGTH - name.length + end - start,
                    );
                    const next = limitBadgeName(
                      name.slice(0, start) + pasted + name.slice(end),
                    );
                    setName(next);
                    setErrorMessage(null);
                    const caret = Math.min(start + pasted.length, next.length);
                    requestAnimationFrame(() => {
                      if (input.isConnected) {
                        input.setSelectionRange(caret, caret);
                      }
                    });
                  }}
                  maxLength={BADGE_NAME_MAX_LENGTH}
                  className={INPUT_CLASS}
                />
                <p
                  id={nameCountId}
                  className="mt-1.5 text-right font-tech text-muted-foreground text-xs tabular-nums"
                >
                  {name.length} / {BADGE_NAME_MAX_LENGTH}
                </p>
              </div>

              <div>
                <label
                  htmlFor={emailId}
                  className="mb-1.5 block font-tech text-sm text-muted-foreground uppercase tracking-[0.12em]"
                >
                  {messages.emailLabel}
                </label>
                <input
                  id={emailId}
                  name="email"
                  type="email"
                  // Reject oversized addresses without silently clipping a pasted domain.
                  pattern={`.{1,${EMAIL_MAX_LENGTH}}`}
                  required
                  disabled={!acceptingSignups || status === "submitting"}
                  autoComplete="email"
                  onInvalid={({ currentTarget }) => {
                    if (currentTarget.validity.patternMismatch)
                      currentTarget.setCustomValidity(messages.errorEmail);
                  }}
                  onChange={({ currentTarget }) => {
                    currentTarget.setCustomValidity("");
                    setErrorMessage("");
                  }}
                  placeholder={messages.emailPlaceholder}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            {/* Honeypot. Hidden from humans, not from bots. Not `display:none`,
                which some bots detect — off-screen with aria-hidden instead. */}
            <div
              aria-hidden="true"
              className="-left-[9999px] absolute h-0 w-0 overflow-hidden"
            >
              <label htmlFor={hpId}>Favorite season</label>
              <input
                id={hpId}
                name="favoriteSeason"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                data-1p-ignore="true"
                data-lpignore="true"
                data-form-type="other"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            {acceptingSignups ? (
              <>
                <Script
                  src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                  strategy="lazyOnload"
                />
                {/* Compact is the only size that fits a 320px column. Turnstile's
                    flexible widget is at least 300px, wider than this form.
                    interaction-only keeps a passed check invisible. The
                    compact success card cannot be restyled and does not match
                    the fields. A real challenge still appears here. */}
                <div
                  className="cf-turnstile [&:has(iframe)]:mt-5"
                  data-sitekey={turnstileSiteKey}
                  data-theme="auto"
                  data-action="waitlist"
                  data-appearance="interaction-only"
                  data-size="compact"
                />
              </>
            ) : null}

            <button
              type="submit"
              disabled={
                !acceptingSignups || !canSubmit || status === "submitting"
              }
              className="mt-5 w-full rounded-xl border-2 border-ring bg-primary px-5 py-4 font-bold text-base text-primary-foreground uppercase tracking-[0.08em] motion-safe:transition hover:brightness-110 motion-safe:active:scale-[0.99] disabled:opacity-60"
            >
              {!acceptingSignups
                ? messages.submitClosed
                : status === "submitting"
                  ? messages.submitting
                  : messages.submit}
            </button>
            {errorMessage ? (
              <div
                ref={feedbackRef}
                role="alert"
                tabIndex={-1}
                className="mt-4 rounded-xl px-4 py-3 font-semibold text-base text-destructive"
              >
                {errorMessage}
              </div>
            ) : null}

            {/*
              CONSENT_COPY is deliberately NOT translated.

              This exact string is written verbatim onto every waitlist row, so
              that each person keeps the wording they actually agreed to. Show a
              German sentence here while storing the English one and the record
              no longer matches what was consented to, which is the whole reason
              the text is stored rather than a boolean.

              Localising it properly means the server picking the string by
              locale from its own copy of the catalogs and storing that — never
              trusting a client-supplied consent string, which would be
              tamperable. Until that lands, English is the honest option: the
              text shown and the text stored are the same.
            */}
            <p className="mt-3.5 text-sm text-muted-foreground leading-relaxed">
              {acceptingSignups ? (
                <span lang="en">{CONSENT_COPY}</span>
              ) : (
                messages.closedNotice
              )}
              {acceptingSignups &&
              messages.consentSummary !== en.waitlist.consentSummary ? (
                <span> {messages.consentSummary}</span>
              ) : null}{" "}
              <a
                href="/privacy"
                className="inline-flex min-h-11 items-center text-foreground underline underline-offset-2"
              >
                {messages.privacyLink}
              </a>
            </p>
          </form>
        )}
      </div>
      {/* The lanyard sits behind the nav stacking layer; the language menu
          raises the header further while open. */}
      <div className="relative z-badge hidden md:col-start-2 md:row-span-2 md:row-start-1 md:block md:pt-2">
        {launch.mode === "live" ? (
          <div className="rounded-3xl border border-border bg-card/40 p-8 text-center">
            <CompassPaw className="mx-auto h-48 w-48 text-primary" />
            <p className="mt-8 text-3xl font-bold">ConPaws</p>
            <p className="mt-4 text-muted-foreground">iOS · Android</p>
          </div>
        ) : (
          <Badge name={name} hint={messages.badgeHint} />
        )}
      </div>
    </div>
  );
}
