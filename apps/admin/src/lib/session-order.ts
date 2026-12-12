export const sessionEndErrors = {
  endsAtDate: "Choose the start date or a later date.",
  endsAt: "Enter a valid local end time after the start time.",
};

// The convention clock uses zero-padded local minutes, even for overnight events.
export function invalidSessionEnd(start: string, end: string) {
  if (end > start) return undefined;
  return end.slice(0, 10) < start.slice(0, 10) ? "endsAtDate" : "endsAt";
}
