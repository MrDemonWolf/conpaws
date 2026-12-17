import { describe, expect, it } from "vitest";
import { categoryAccentColor, categoryAccentIndex } from "./category-color";

describe("categoryAccentIndex", () => {
  it("is stable and ignores case and spacing", () => {
    const art = categoryAccentIndex("Art");
    expect(art).not.toBeNull();
    expect(categoryAccentIndex(" art ")).toBe(art);
    expect(categoryAccentIndex("ART")).toBe(art);
    expect(categoryAccentIndex("Art")).toBe(art);
  });

  it("returns null for no category", () => {
    expect(categoryAccentIndex(null)).toBeNull();
    expect(categoryAccentIndex("   ")).toBeNull();
  });

  it("spreads a realistic set of names across the accents", () => {
    const names = [
      "Art",
      "Community",
      "Fursuiting",
      "Games",
      "Writing",
      "Performance",
      "Making",
      "Photography",
      "Gaming",
      "Social",
      "Wellness",
      "Music",
      "Dance",
      "Panels",
      "Workshops",
      "Meetups",
    ];
    const used = new Set(names.map((name) => categoryAccentIndex(name)));
    expect(used.size).toBeGreaterThanOrEqual(6);
  });
});

describe("categoryAccentColor", () => {
  it("resolves a hex per scheme", () => {
    expect(categoryAccentColor("Art", "light")).toMatch(/^#[0-9a-f]{6}$/);
    expect(categoryAccentColor("Art", "dark")).toMatch(/^#[0-9a-f]{6}$/);
    expect(categoryAccentColor(null, "light")).toBeNull();
  });
});
