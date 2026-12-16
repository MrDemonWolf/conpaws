/**
 * A scan of what is true today and what the Terms already reserve for later.
 * Prices stay in the Terms. This does not offer a subscription.
 */
export function LegalStatus() {
  return (
    <div className="my-8 grid gap-3 sm:grid-cols-2">
      <section className="rounded-2xl border border-border bg-card px-4 py-4">
        <p className="mb-2 font-tech text-[11px] text-foreground uppercase tracking-[0.14em]">
          Available now
        </p>
        <p className="mb-0 text-base text-muted-foreground leading-relaxed">
          The schedule app is free and stays on your phone. The website waitlist
          is open. There is no subscription to buy, manage, or cancel.
        </p>
      </section>
      <section className="rounded-2xl border-2 border-ring bg-card px-4 py-4">
        <p className="mb-2 font-tech text-[11px] text-foreground uppercase tracking-[0.14em]">
          When ConPaws+ is offered
        </p>
        <p className="mb-0 text-base text-muted-foreground leading-relaxed">
          It is not offered yet. The Terms describe the planned subscription.
          The App Store or Google Play will show the price, trial, and renewal
          before anyone pays, and that store is where the subscription is
          managed.
        </p>
      </section>
    </div>
  );
}
