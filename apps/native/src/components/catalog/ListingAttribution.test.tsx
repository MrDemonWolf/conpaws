import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/useOpenLink", () => ({ useOpenLink: () => () => {} }));
vi.mock("react-native", () => ({
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui", () => ({
  Row: ({
    children,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    accessibilityLabel: string;
  }) => (
    <a href="https://example.test" aria-label={accessibilityLabel}>
      {children}
    </a>
  ),
  Text: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

import {
  ListingAttribution,
  SavedListingAttribution,
} from "./ListingAttribution";

describe("listing attribution", () => {
  it("renders one staff label and claim link for an old listing without metadata", () => {
    const markup = renderToStaticMarkup(
      <ListingAttribution edition={{ name: "Sample Con" }} />,
    );
    expect(markup.match(/catalog\.providedByStaff/g)).toHaveLength(1);
    expect(markup).toContain("catalog.claimListing");
  });
  it("renders the saved staff label offline without any catalog query", () => {
    const markup = renderToStaticMarkup(
      <SavedListingAttribution
        convention={{
          catalogSlug: "sample-con",
          name: "Sample Con",
          providedBy: "conpaws_staff",
          officialUrl: "https://example.test",
        }}
      />,
    );
    expect(markup.match(/catalog\.providedByStaff/g)).toHaveLength(1);
    expect(markup).toContain("catalog.claimListing");
  });
  it("omits the staff attribution for organizer listings", () => {
    expect(
      renderToStaticMarkup(
        <ListingAttribution
          edition={{ name: "Sample Con", providedBy: "organizer" }}
        />,
      ),
    ).toBe("");
  });
  it("shows only https official sites", () => {
    expect(
      renderToStaticMarkup(
        <ListingAttribution
          edition={{ name: "Sample Con", officialUrl: "https://example.test" }}
        />,
      ),
    ).toContain("catalog.officialSite");
    expect(
      renderToStaticMarkup(
        <ListingAttribution
          edition={{ name: "Sample Con", officialUrl: "tel:123" }}
        />,
      ),
    ).not.toContain("catalog.officialSite");
  });
});
