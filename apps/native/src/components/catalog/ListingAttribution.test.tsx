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
  Badge: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

import { CatalogEditionRow } from "./CatalogEditionRow";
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
  it("credits the organizer online and offline without inviting them to claim their own listing", () => {
    const edition = { name: "Sample Con", providedBy: "organizer" } as const;
    for (const element of [
      <ListingAttribution key="online" edition={edition} />,
      <SavedListingAttribution
        key="saved"
        convention={{
          ...edition,
          catalogSlug: "sample-con",
          officialUrl: null,
        }}
      />,
    ]) {
      const markup = renderToStaticMarkup(element);
      expect(markup).toContain("catalog.listedByConvention");
      expect(markup).not.toContain("catalog.providedByStaff");
      expect(markup).not.toContain("catalog.claimListing");
    }
  });

  it.each([
    ["organizer", "catalog.listedByConvention"],
    ["conpaws_staff", "catalog.providedByStaff"],
    [undefined, "catalog.providedByStaff"],
  ] as const)(
    "reads the publisher and schedule status in a %s listing",
    (providedBy, credit) => {
      const row = renderToStaticMarkup(
        <CatalogEditionRow
          edition={{ name: "Sample Con", city: "Example City", providedBy }}
          dateRange="July 18"
          scheduleReady={false}
          scheduleReadyLabel="Ready"
          scheduleNotYetLabel="Not released"
          onPress={vi.fn()}
        />,
      );
      expect(row).toContain(
        `aria-label="Sample Con, July 18, Example City, ${credit}, Not released"`,
      );
      expect(row).toContain(`>${credit}<`);
    },
  );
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
