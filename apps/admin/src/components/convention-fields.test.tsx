import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConventionFields } from "./convention-fields";
import { Field } from "./ui";

describe("convention detail fields", () => {
  it("links a new draft's end-date error to the end date", () => {
    const message = "Enter a valid end date on or after the start date.";
    const html = renderToStaticMarkup(
      <ConventionFields
        fieldError={(name) => (name === "endsOn" ? message : undefined)}
        slugConflict={false}
      />,
    );
    const control = html.match(/<input\b[^>]*\bname="endsOn"[^>]*>/)?.[0];
    expect(control).toContain('aria-invalid="true"');
    const errorId = control?.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(html).toContain(`id="${errorId}" role="alert"`);
    expect(html).toContain(`>${message}</span>`);
  });

  it("retains saved details and highlights a conflicting public URL key", () => {
    const html = renderToStaticMarkup(
      <ConventionFields
        convention={{
          name: "Autumn Con",
          acronym: "AC",
          slug: "autumn-con",
          startsOn: "2026-11-14",
          endsOn: "2026-11-15",
          timezone: "Europe/London",
          venue: "",
          city: "York",
          region: "",
          country: "UK",
          availability: "open",
          scheduleStatus: "partial",
          officialUrl: "https://example.org",
          sourceVerifiedAt: "2026-11-01",
        }}
        fieldError={() => undefined}
        slugConflict
      />,
    );
    expect(html).toContain('value="Europe/London"');
    expect(html).toContain('value="2026-11-01"');
    expect(html).toMatch(/<option value="open" selected/);
    expect(html).toMatch(/<option value="partial" selected/);
    expect(html.match(/<input\b[^>]*\bname="slug"[^>]*>/)?.[0]).toContain(
      'aria-invalid="true"',
    );
  });

  it("keeps the label, error, hint and caller-provided description distinct", () => {
    const html = renderToStaticMarkup(
      <Field
        id="slug"
        label="URL key"
        error="Choose a different key."
        hint="Use lowercase letters."
        aria-describedby="context"
      />,
    );
    expect(html).toMatch(/<label for="slug"[^>]*>URL key<\/label>/);
    expect(html).toContain('aria-describedby="slug-error slug-hint context"');
    expect(html).toContain('id="slug-error"');
    expect(html).toContain('id="slug-hint"');
  });
});
