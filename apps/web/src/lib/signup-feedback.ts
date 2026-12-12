export const BADGE_NAME_MAX_LENGTH = 32;
export const EMAIL_MAX_LENGTH = 254;

// Keep the existing public 400 responses stable. The form uses the same
// strings to choose a translated message without displaying a server body.
export const signupValidation = {
  email: "That email doesn't look right.",
  name: "Names can use letters, numbers, spaces, apostrophes and hyphens.",
  verification: "We couldn't verify that you're human. Please try again.",
} as const;

export function signupFeedbackKey(status: number, error: unknown) {
  switch (status) {
    case 400:
      if (error === signupValidation.email) return "errorEmail";
      if (error === signupValidation.name) return "errorName";
      if (error === signupValidation.verification) return "errorVerification";
      return "errorGeneric";
    case 413:
      return "errorSize";
    case 429:
      return "errorLimit";
    case 503:
      return error === "closed" ? "closedNotice" : "errorUnavailable";
    default:
      return "errorGeneric";
  }
}
