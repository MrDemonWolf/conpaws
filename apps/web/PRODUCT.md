# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The public site speaks first to furry convention attendees deciding whether to join the beta. They are planning a weekend in a loud venue with unreliable Wi-Fi, and they do not want an account.

Public labels on those pages are Attendees, Convention teams, Publishers, and ConPaws staff. The URL slugs are `attendees`, `teams`, `publishers`, and `staff`. Old slugs `goers`, `runners`, and `admins` redirect there.

Secondary readers, each with a public “how it works” page:

- Con runners: an organization owner or organization editor invited to maintain their own convention. They never receive a platform staff role.
- Publishers: anyone with access to that convention who publishes it. Publishing writes an immutable public snapshot. Draft edits stay private.
- Admins: ConPaws platform staff (`owner` and `editor`). They create organizations, attach a convention, and invite that org’s lead. A platform `member` has no catalog-wide rights.

## Product Purpose

ConPaws is a local-first schedule companion for furry conventions, on iOS and Android. Success for this site is a visitor who understands the attendee job, can see how runners and staff publish a convention, and joins the live beta waitlist. The app is not in the stores yet.

## Positioning

The schedule lives on the phone. Attendees import a Sched link or an `.ics` file, or open a published catalog convention, then star events and set reminders that keep working offline. No account is required. A catalog page is either a published snapshot or it is not public.

## Operating Context

Attendees use the app in hallways and panel rooms. Con runners and staff use a private invite-only console. The public website and the public API read published snapshots only. The website is a pre-launch marketing site plus legal pages, with a live waitlist. Signup is double opt-in. The badge count is the confirmed waitlist count, or the fallback `0001` when that count cannot be established. Zero is never shown for an outage.

## Capabilities and Constraints

Shipped, and safe to claim:

- Import an `.ics` file or a Sched link, and re-import without dropping starred events.
- Browse a convention schedule in that convention’s timezone.
- Star events into a personal plan and set reminders, including how early.
- Surface 18+ and photosensitivity flags that arrive with the schedule.
- Use the saved plan and reminders offline. A connection is required to download or refresh a schedule.
- Download a published catalog convention. The attendee can also start a schedule from scratch.
- Free for schedules, imports, reminders, and offline use. ConPaws+ is planned and not for sale.
- Beta waitlist on this site. One confirmation email, then one invitation when TestFlight and Play testing open. Unsubscribe on every email.
- English and 22 other published locales. New public pages ship in all of them.

Not claimed, because they are not the product yet: attendee accounts, cloud sync through ConPaws, store download buttons, RevenueCat purchases, social features, lead retrieval, or a public self-serve admin signup.

Console truth for the role pages, in plain language only: organization staff see only their organization. Platform staff are shown to them as “ConPaws staff.” The public credit is “Provided by ConPaws staff” or “Listed by the convention,” and it changes on the next publish. Do not print admin URLs, invite links, codes, or member addresses.

## Brand Commitments

The waitlist keeps the current badge: portrait card, strap slot, clip, pointer tilt, sway, holographic strip, shine, the typed name echoed on the card, and the four-digit number rolling to the confirmed count. It stays decorative and `aria-hidden`. The form is the control. The removed physics lanyard stays removed.

The name is ConPaws, made by MrDemonWolf, Inc. Fictional schedule samples stay labeled as samples. Voice can be warm and con-floor specific. It does not invent attendance numbers, hotel partners, or charity totals.

## Evidence on Hand

Live waitlist and confirmed-count badge. Fictional in-page schedule samples. No attendee testimonials, no press logos, and no store listing. Legal pages already describe the waitlist.

## Product Principles

- Show the phone doing the job before asking for an email.
- Say “on your phone, no account” in the first screen.
- Separate goer, runner, publisher, and admin without pretending they share one login.
- A missing count is `0001`, never “nobody signed up.”
- Every locale gets the new pages. A language switcher must not land on English.

## Accessibility & Inclusion

Visible focus, keyboard use, and reduced motion already gate the badge roll and tilt. Content flags for 18+ and photosensitivity are part of the product story. Dynamic text and 320px layouts stay in scope. Color pairs keep the existing contrast test passing.
