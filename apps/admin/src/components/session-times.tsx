"use client";

import type { FormEvent, ReactNode } from "react";
import { invalidSessionEnd, sessionEndErrors } from "../lib/session-order";

// Stop a reversed range before navigation would discard the organizer's draft.
// Server actions independently check the submitted values.
function checkOrder(event: FormEvent<HTMLFieldSetElement>) {
  const { elements } = event.currentTarget;
  const startDate = elements.namedItem("startsAtDate");
  const startTime = elements.namedItem("startsAtTime");
  const endDate = elements.namedItem("endsAtDate");
  const endTime = elements.namedItem("endsAtTime");
  if (
    !(startDate instanceof HTMLInputElement) ||
    !(startTime instanceof HTMLInputElement) ||
    !(endDate instanceof HTMLInputElement) ||
    !(endTime instanceof HTMLInputElement)
  )
    return;

  const issue =
    startDate.value && startTime.value && endDate.value && endTime.value
      ? invalidSessionEnd(
          `${startDate.value}T${startTime.value}`,
          `${endDate.value}T${endTime.value}`,
        )
      : undefined;
  endDate.setCustomValidity(
    issue === "endsAtDate" ? sessionEndErrors.endsAtDate : "",
  );
  endTime.setCustomValidity(issue === "endsAt" ? sessionEndErrors.endsAt : "");
}

export function SessionTimes({ children }: { children: ReactNode }) {
  return (
    <fieldset
      className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,19.5rem),1fr))] gap-3"
      onInput={checkOrder}
    >
      <legend className="sr-only">Local session dates and times</legend>
      {children}
    </fieldset>
  );
}
