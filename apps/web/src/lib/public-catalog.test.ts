import { describe, expect, it } from "vitest";
import { appFindLink } from "./public-catalog";

describe("app deep link", () => {
  it("opens the catalog find screen for a published slug", () => {
    expect(appFindLink("sample-con")).toBe(
      "conpaws://convention/find/sample-con",
    );
  });

  it("refuses a slug the public API would reject", () => {
    expect(appFindLink("Sample Con")).toBeNull();
    expect(appFindLink("../admin")).toBeNull();
  });
});
