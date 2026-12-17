// Review-only color studies for the home share card. Does not replace
// public/og. Run: bun apps/web/scripts/og-ideas.ts
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import {
  cardMarkup,
  OG_HEIGHT,
  OG_WIDTH,
  type OgPalette,
  staticCards,
} from "./generate-og";

const OUT = join(homedir(), "Desktop", "conpaws-og-ideas");

const HEADLESS_SHELL = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);

const softShadow = "0 16px 32px -24px rgb(23 23 23 / 28%)";

const ideas: { file: string; palette: OgPalette }[] = [
  {
    file: "1-ink.png",
    palette: {
      paper: "#ffffff",
      ink: "#171717",
      muted: "#5c5c5c",
      brand: "#171717",
      wash: "#f3f4f5",
      accent: "#0faced",
      action: "#0faced",
      actionInk: "#041f2e",
      actionBorder: "0",
      shadow: softShadow,
    },
  },
  {
    file: "2-button.png",
    palette: {
      paper: "#ffffff",
      ink: "#171717",
      muted: "#5c5c5c",
      brand: "#171717",
      wash: "#f6f6f6",
      accent: "#171717",
      action: "#0faced",
      actionInk: "#041f2e",
      actionBorder: "0",
      shadow: softShadow,
    },
  },
  {
    file: "3-dust.png",
    palette: {
      paper: "#f6f4f1",
      ink: "#1f1c19",
      muted: "#5e5952",
      brand: "#3e5c57",
      wash: "#ece7e1",
      accent: "#6d8b84",
      action: "#3e5c57",
      actionInk: "#f6f4f1",
      actionBorder: "0",
      shadow: "0 16px 32px -24px rgb(62 92 87 / 35%)",
    },
  },
  {
    file: "4-night.png",
    palette: {
      paper: "#141414",
      ink: "#f3f3f3",
      muted: "#c4c4c4",
      brand: "#f3f3f3",
      wash: "#1c1c1c",
      accent: "#0faced",
      action: "#0faced",
      actionInk: "#041f2e",
      actionBorder: "0",
      shadow: "0 16px 32px -20px rgb(0 0 0 / 55%)",
    },
  },
  {
    file: "5-outline.png",
    palette: {
      paper: "#ffffff",
      ink: "#171717",
      muted: "#5c5c5c",
      brand: "#171717",
      wash: "#ffffff",
      accent: "#d6d6d6",
      action: "#ffffff",
      actionInk: "#171717",
      actionBorder: "2px solid #171717",
      shadow: "none",
    },
  },
];

const home = staticCards().find((card) => card.file === "home.png");
if (!home) throw new Error("Home card is missing.");

const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ executablePath: HEADLESS_SHELL }));
try {
  const page = await browser.newPage({
    viewport: { width: OG_WIDTH, height: OG_HEIGHT },
    deviceScaleFactor: 1,
  });
  mkdirSync(OUT, { recursive: true });
  for (const idea of ideas) {
    await page.setContent(cardMarkup(home, idea.palette), {
      waitUntil: "load",
    });
    await page.evaluate(() => document.fonts.ready);
    const file = join(OUT, idea.file);
    writeFileSync(
      file,
      await page.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT },
      }),
    );
    console.log(file);
  }
} finally {
  await browser.close();
}
