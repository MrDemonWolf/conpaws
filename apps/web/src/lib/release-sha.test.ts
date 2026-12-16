import { describe, expect, it } from "vitest";
import { releaseSha } from "./release-sha";

const TIP = "a".repeat(40);
const ROLLBACK = "b".repeat(40);

describe("releaseSha", () => {
  it("prefers the checked-out commit over the workflow tip", () => {
    expect(releaseSha({ CONPAWS_RELEASE_SHA: ROLLBACK, GITHUB_SHA: TIP })).toBe(
      ROLLBACK,
    );
  });

  it("uses the workflow tip when no checkout stamp is set", () => {
    expect(releaseSha({ GITHUB_SHA: TIP })).toBe(TIP);
  });

  it("ignores a blank stamp", () => {
    expect(releaseSha({ CONPAWS_RELEASE_SHA: "  ", GITHUB_SHA: TIP })).toBe(
      TIP,
    );
  });

  it("reports local outside CI", () => {
    expect(releaseSha({})).toBe("local");
  });
});
