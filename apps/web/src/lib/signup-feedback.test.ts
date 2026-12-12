import { describe, expect, it } from "vitest";
import { getMessages, translatedLocales } from "@/i18n";
import { signupFeedbackKey, signupValidation } from "./signup-feedback";

describe("waitlist feedback", () => {
  it.each([
    [400, signupValidation.email, "errorEmail"],
    [400, signupValidation.name, "errorName"],
    [400, signupValidation.verification, "errorVerification"],
    [413, undefined, "errorSize"],
    [429, null, "errorLimit"],
    [503, "closed", "closedNotice"],
    [503, undefined, "errorUnavailable"],
    [400, "unexpected response", "errorGeneric"],
    [500, "closed", "errorGeneric"],
  ] as const)(
    "maps %i to the local message for %s",
    (status, error, expected) => {
      const key = signupFeedbackKey(status, error);
      expect(key).toBe(expected);
      for (const locale of translatedLocales()) {
        expect(getMessages(locale).waitlist[key].trim()).not.toBe("");
      }
    },
  );
});
