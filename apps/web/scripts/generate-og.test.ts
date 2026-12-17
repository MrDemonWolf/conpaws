import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "../src/i18n/messages/en.json";
import {
  COMPANY_PAGES,
  cardMarkup,
  conventionCard,
  parseConventions,
  parseGenerateOgArgs,
  staticCards,
} from "./generate-og";

const pageSource = (path: string) =>
  readFileSync(new URL(path, import.meta.url), "utf8");

describe("static Open Graph cards", () => {
  const cards = staticCards();

  it("uses the exact English page copy", () => {
    const home = cards.find((card) => card.file === "home.png");
    const how = cards.find((card) => card.file === "how.png");
    const schedules = cards.find((card) => card.file === "schedules.png");
    const company = cards.find((card) => card.file === "company.png");
    expect(home).toMatchObject({
      title: en.hero.title,
      accent: en.hero.titleAccent,
      body: en.hero.body,
      action: en.nav.joinWaitlist,
      footnote: en.hero.platforms,
      caption: en.showcase.note,
      preview: "browse.png",
    });
    expect(how).toMatchObject({
      title: en.roles.hubTitle,
      body: "Pick the job you have.",
      preview: "plan.png",
      items: [],
    });
    expect(en.roles.hubBody.startsWith("Pick the job you have.")).toBe(true);
    expect(schedules).toMatchObject({
      title: en.catalog.indexTitle,
      body: en.catalog.indexBody,
      preview: null,
    });
    expect(company?.lines).toEqual(COMPANY_PAGES.map((page) => page.title));
    expect(company?.items).toEqual([]);
    expect(company?.preview).toBeNull();
  });

  it("keeps company titles identical to the route metadata", () => {
    const company = staticCards().find((card) => card.file === "company.png");
    const sources = [
      "../src/app/(marketing)/(legal)/support/page.mdx",
      "../src/app/(marketing)/(legal)/privacy/page.mdx",
      "../src/app/(marketing)/(legal)/terms/page.mdx",
      "../src/app/(marketing)/updates/page.tsx",
    ].map(pageSource);
    for (const title of company?.lines ?? []) {
      expect(sources.some((source) => source.includes(title))).toBe(true);
    }
  });

  it("draws a white card from the real mark and does not offer unshipped features", () => {
    const markup = staticCards()
      .map((card) => cardMarkup(card))
      .join("\n");
    expect(markup).toContain("width: 1200px");
    expect(markup).toContain("height: 630px");
    expect(markup).toContain("background: #ffffff");
    expect(markup).toContain('fill="#005575"');
    expect(markup).not.toContain("#0b0d11");
    expect(markup).not.toContain("#14181e");
    expect(markup).not.toContain("color: #0faced");
    expect(markup).not.toContain("Dealers Den");
    expect(markup).not.toContain("ConPaws+");
    expect(markup).not.toContain("App Store");
    expect(markup).not.toContain("Google Play");
    expect(markup).toContain("m99.7 36.7");
    expect(markup).toContain("data:image/png;base64,");
  });
});

describe("convention cards", () => {
  it("reads a local JSON list and keeps the supplied text", () => {
    const [card] = parseConventions(
      JSON.stringify([
        {
          slug: "river-city",
          name: "River & City",
          city: "Austin",
          dates: "May 1 – May 3",
        },
      ]),
    ).map(conventionCard);
    expect(card?.file).toBe("c/river-city.png");
    expect(card?.preview).toBeNull();
    const markup = card ? cardMarkup(card) : "";
    expect(markup).toContain("River &amp; City");
    expect(markup).toContain("Austin");
    expect(markup).toContain("May 1 – May 3");
    expect(markup).toContain("conpaws.com/c/river-city");
    expect(markup).not.toContain("data:image/png;base64,");
  });

  it("rejects path-like slugs and a non-list", () => {
    expect(() =>
      parseConventions(
        '[{"slug":"../secret","name":"X","city":"","dates":""}]',
      ),
    ).toThrow(/slug/i);
    expect(() => parseConventions('{"slug":"river-city"}')).toThrow(/list/i);
  });

  it("accepts a file path or stdin marker", () => {
    expect(parseGenerateOgArgs([])).toEqual({ conventions: null });
    expect(parseGenerateOgArgs(["--conventions", "published.json"])).toEqual({
      conventions: "published.json",
    });
    expect(parseGenerateOgArgs(["--conventions", "-"])).toEqual({
      conventions: "-",
    });
    expect(() => parseGenerateOgArgs(["--conventions"])).toThrow(/Usage/);
  });
});
