import { describe, expect, it } from "vitest";
import { adminErrorMessage, messageForKey } from "./admin-error-message";
import { catalogFieldError } from "./catalog-field-error";

describe("adminErrorMessage", () => {
  it("maps slug and missing redirects to visible messages", () => {
    expect(adminErrorMessage("slug")).toMatch(/slug is already in use/);
    expect(adminErrorMessage("missing")).toMatch(/no longer exists/);
    expect(adminErrorMessage("other")).toBeNull();
    expect(adminErrorMessage("constructor")).toBeNull();
    expect(messageForKey({ saved: "Saved." }, ["saved"])).toBeUndefined();
  });
});

describe("catalog form validation feedback", () => {
  it("renders application copy for the submitted form and field only", () => {
    const query = {
      error: "invalid",
      field: "endsOn",
      message: "obsolete wording",
    };
    expect(catalogFieldError(query, "endsOn")).toBe(
      "Enter a valid end date on or after the start date.",
    );
    expect(catalogFieldError(query, "startsOn")).toBeUndefined();
    expect(
      catalogFieldError({ ...query, error: "invalid-event" }, "endsOn"),
    ).toBeUndefined();
    expect(catalogFieldError({ error: "invalid", field: "name" }, "name")).toBe(
      "Enter between 2 and 120 characters.",
    );
    expect(
      catalogFieldError({ error: "invalid-event", field: "room" }, "room"),
    ).toBe("Use up to 100 characters.");
  });
});
