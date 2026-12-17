import { readFileSync } from "node:fs";
import { Badge } from "@conpaws/ui/components/badge";
import { buttonVariants } from "@conpaws/ui/components/button";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("../../../../packages/ui/src/styles/globals.css", import.meta.url),
  "utf8",
);

type Rgb = [number, number, number];

function color(block: string, name: string): Rgb {
  const hex = [
    ...block.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "gi")),
  ].at(-1)?.[1];
  if (!hex) throw new Error(`Missing --${name}`);
  const channel = (offset: number) =>
    Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return [channel(1), channel(3), channel(5)];
}

function luminance(channels: Rgb): number {
  const linear = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  return (
    0.2126 * linear(channels[0]) +
    0.7152 * linear(channels[1]) +
    0.0722 * linear(channels[2])
  );
}

function contrast(first: Rgb, second: Rgb): number {
  const firstLight = luminance(first);
  const secondLight = luminance(second);
  return (
    (Math.max(firstLight, secondLight) + 0.05) /
    (Math.min(firstLight, secondLight) + 0.05)
  );
}

function expectVisibleFocus(theme: string) {
  const ring = color(theme, "ring");
  for (const surface of [
    "background",
    "card",
    "popover",
    "secondary",
    "muted",
    "accent",
  ]) {
    expect(
      contrast(ring, color(theme, surface)),
      surface,
    ).toBeGreaterThanOrEqual(3);
  }
}

const lightTheme = /:root\s*\{([\s\S]*?)\}/;
const darkTheme = /\.dark\s*\{([\s\S]*?)\}/;

it("keeps keyboard focus visible on admin surfaces", () => {
  const adminCss = readFileSync(
    new URL("../../../admin/src/app/globals.css", import.meta.url),
    "utf8",
  );
  const shared = css.match(lightTheme)?.[1];
  const admin = adminCss.match(lightTheme)?.[1];
  if (!shared || !admin) throw new Error("Missing admin theme");
  expectVisibleFocus(`${shared}\n${admin}`);
});

describe.each([
  ["light", lightTheme],
  ["dark", darkTheme],
] as const)("shared web %s theme", (_, pattern) => {
  const block = css.match(pattern)?.[1];
  if (!block) throw new Error(`Missing theme: ${pattern}`);

  it("keeps keyboard focus visible on shared surfaces", () => {
    expectVisibleFocus(block);
  });

  it("keeps filled action labels above AA contrast", () => {
    for (const name of ["primary", "destructive"]) {
      expect(
        contrast(color(block, name), color(block, `${name}-foreground`)),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps destructive button hover labels above AA on page and card", () => {
    for (const surface of ["background", "card"]) {
      const backdrop = color(block, surface);
      const fill = color(block, "destructive");
      const hover: Rgb = [
        fill[0] * 0.9 + backdrop[0] * 0.1,
        fill[1] * 0.9 + backdrop[1] * 0.1,
        fill[2] * 0.9 + backdrop[2] * 0.1,
      ];
      expect(
        contrast(hover, color(block, "destructive-foreground")),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe.each([
  ["light", lightTheme, /html\.light\s*\{([\s\S]*?)\}/],
  ["dark", darkTheme, /html\.dark\s*\{([\s\S]*?)\}/],
] as const)("website %s surfaces", (_, sharedPattern, websitePattern) => {
  const websiteCss = readFileSync(
    new URL("../index.css", import.meta.url),
    "utf8",
  );
  const sharedTheme = css.match(sharedPattern)?.[1];
  const websiteTheme = websiteCss.match(websitePattern)?.[1];
  if (!sharedTheme || !websiteTheme) throw new Error("Missing website theme");
  const resolved = `${sharedTheme}\n${websiteTheme}`;

  it("keeps website surfaces and supporting text neutral", () => {
    for (const name of [
      "background",
      "foreground",
      "card",
      "card-foreground",
      "popover",
      "popover-foreground",
      "primary-foreground",
      "secondary",
      "secondary-foreground",
      "muted",
      "muted-foreground",
      "accent",
      "accent-foreground",
      "destructive-foreground",
      "border",
      "input",
    ]) {
      const [red, green, blue] = color(resolved, name);
      expect(red, name).toBe(green);
      expect(green, name).toBe(blue);
    }
  });

  it("keeps foreground pairs readable on page, raised and supporting surfaces", () => {
    for (const surface of [
      "background",
      "card",
      "popover",
      "secondary",
      "muted",
      "accent",
    ])
      for (const text of ["foreground", "muted-foreground"])
        expect(
          contrast(color(resolved, surface), color(resolved, text)),
        ).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps paired actions and semantic text readable on the website", () => {
    for (const name of ["primary", "destructive"])
      expect(
        contrast(color(resolved, name), color(resolved, `${name}-foreground`)),
      ).toBeGreaterThanOrEqual(4.5);
    for (const surface of ["background", "card", "secondary", "muted"]) {
      const backdrop = color(resolved, surface);
      for (const name of ["primary", "destructive"]) {
        const fill = color(resolved, name);
        expect(contrast(fill, backdrop)).toBeGreaterThanOrEqual(4.5);
        const hover: Rgb = [
          fill[0] * 0.9 + backdrop[0] * 0.1,
          fill[1] * 0.9 + backdrop[1] * 0.1,
          fill[2] * 0.9 + backdrop[2] * 0.1,
        ];
        expect(
          contrast(hover, color(resolved, `${name}-foreground`)),
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps input boundaries visible on page and card", () => {
    for (const surface of ["background", "card"])
      expect(
        contrast(color(resolved, surface), color(resolved, "input")),
      ).toBeGreaterThanOrEqual(3);
  });

  it("keeps component borders visible on page and card", () => {
    for (const surface of ["background", "card"])
      expect(
        contrast(color(resolved, surface), color(resolved, "border")),
        surface,
      ).toBeGreaterThanOrEqual(3);
  });

  it("keeps focus rings visible on page and supporting surfaces", () => {
    expectVisibleFocus(resolved);
  });

  it("keeps sticky header labels readable over light or dark scrolling content", () => {
    const headerCss = readFileSync(
      new URL("../components/site-header.module.css", import.meta.url),
      "utf8",
    );
    const tint = headerCss.match(/var\(--background\)\s+(\d+)%/)?.[1];
    if (!tint) throw new Error("Missing header tint");
    const opacity = Number(tint) / 100;
    const canvas = color(resolved, "background");
    for (const channel of [0, 1]) {
      const backdrop = canvas.map(
        (value) => value * opacity + channel * (1 - opacity),
      ) as Rgb;
      for (const text of ["foreground", "muted-foreground", "primary"])
        expect(
          contrast(color(resolved, text), backdrop),
        ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(color(resolved, "ring"), backdrop),
      ).toBeGreaterThanOrEqual(3);
    }
  });
});

describe.each([
  ["light", /html\.light\s*\{([\s\S]*?)\}/, /\.con-board\s*\{([\s\S]*?)\}/],
  [
    "dark",
    /html\.dark\s*\{([\s\S]*?)\}/,
    /html\.dark\s+\.con-board\s*\{([\s\S]*?)\}/,
  ],
] as const)("marketing board %s", (theme, pagePattern, boardPattern) => {
  const websiteCss = readFileSync(
    new URL("../index.css", import.meta.url),
    "utf8",
  );
  const page = websiteCss.match(pagePattern)?.[1];
  const board = websiteCss.match(boardPattern)?.[1];
  if (!page || !board) throw new Error("Missing con-board theme");
  // Board tokens win. --primary stays the filled cyan; text uses other tokens.
  const resolved = `${page}\n${board}`;

  it("keeps body and small type on wash at AAA", () => {
    const wash = color(resolved, "wash");
    const ink = color(resolved, "wash-ink");
    const accent = color(resolved, "wash-accent");
    expect(ink[0], "wash-ink").toBe(ink[1]);
    expect(ink[1], "wash-ink").toBe(ink[2]);
    expect(contrast(ink, wash)).toBeGreaterThanOrEqual(7);
    expect(contrast(accent, wash)).toBeGreaterThanOrEqual(7);
    expect(
      contrast(color(resolved, "foreground"), wash),
    ).toBeGreaterThanOrEqual(7);
    if (theme === "dark") {
      expect(accent[0], "wash-accent").toBe(accent[1]);
      expect(accent[1], "wash-accent").toBe(accent[2]);
    }
  });

  it("keeps text accents off the filled button color", () => {
    const primary = color(resolved, "primary");
    const ink = color(resolved, "brand-ink");
    expect(contrast(ink, color(resolved, "background"))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrast(primary, color(resolved, "primary-foreground")),
    ).toBeGreaterThanOrEqual(4.5);
    if (theme === "light") {
      expect(ink).not.toEqual(primary);
      expect(color(resolved, "wash-accent")).not.toEqual(primary);
      expect(contrast(ink, color(resolved, "wash"))).toBeGreaterThanOrEqual(7);
    }
  });

  it("keeps borders and focus visible on page, card, and wash", () => {
    const border = color(resolved, "border");
    const ring = color(resolved, "ring");
    for (const surface of ["background", "card", "wash"]) {
      expect(
        contrast(border, color(resolved, surface)),
        surface,
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrast(ring, color(resolved, surface)),
        surface,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});

it("keeps the preview pause control on board text and border tokens", () => {
  const previewCss = readFileSync(
    new URL("../components/app-preview.module.css", import.meta.url),
    "utf8",
  );
  const pause = previewCss.match(/\.pause\s*\{([\s\S]*?)\}/)?.[1];
  const focus = previewCss.match(/\.pause:focus-visible\s*\{([\s\S]*?)\}/)?.[1];
  if (!pause || !focus) throw new Error("Missing preview pause control");
  expect(pause).toContain("color: var(--foreground)");
  expect(pause).toContain("border: 2px solid var(--border)");
  expect(focus).toContain("outline: 3px solid var(--ring)");
});

it("paints wash copy with the wash tokens", () => {
  const websiteCss = readFileSync(
    new URL("../index.css", import.meta.url),
    "utf8",
  );
  expect(websiteCss).toContain("--muted-foreground: var(--wash-ink)");
  expect(websiteCss).toContain("--brand-ink: var(--wash-accent)");
});

it("keeps badge-stage labels and edges readable on the darkest and lightest stage surfaces", () => {
  const websiteCss = readFileSync(
    new URL("../index.css", import.meta.url),
    "utf8",
  );
  const stage = websiteCss.match(/\.badge-stage\s*\{([\s\S]*?)\}/)?.[1];
  if (!stage) throw new Error("Missing badge stage");
  for (const surface of ["background", "secondary"]) {
    expect(
      contrast(color(stage, "primary"), color(stage, surface)),
      surface,
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(color(stage, "muted-foreground"), color(stage, surface)),
      surface,
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(color(stage, "border"), color(stage, surface)),
      surface,
    ).toBeGreaterThanOrEqual(3);
  }
});

it("uses the tested foreground pair for destructive Button and Badge", () => {
  expect(css).toContain(
    "--color-destructive-foreground: var(--destructive-foreground)",
  );
  expect(buttonVariants({ variant: "destructive" })).toContain(
    "text-destructive-foreground",
  );
  const badge = renderToStaticMarkup(
    createElement(Badge, { variant: "destructive" }, "Delete"),
  );
  expect(badge).toContain("text-destructive-foreground");
  expect(badge).not.toContain("text-white");
});
