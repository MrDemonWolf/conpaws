// Static Open Graph cards. Run locally or in CI. Do not import this from a
// request handler, and do not call the live catalog API from here.
//
//   bun apps/web/scripts/generate-og.ts
//   bun apps/web/scripts/generate-og.ts --conventions published.json
//   bun apps/web/scripts/generate-og.ts --conventions -   # JSON list on stdin
//
// Writes public/og/home.png, how.png, schedules.png, and company.png, and
// copies the home card to public/og.png so older shares keep resolving.
// A conventions file is a JSON list of {slug, name, city, dates} and adds
// public/og/c/{slug}.png. Slugs use the public catalog pattern.
//
// The mark is read from src/app/icon.svg. Product shots are the existing
// public/app-preview PNGs. Text is the English page copy, not a paraphrase.
// Playwright renders the SVG/HTML card. If the default browser is missing,
// the known headless shell under ~/Library/Caches/ms-playwright is used.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLIC_CATALOG_SLUG } from "@conpaws/catalog/slug";
import { type Browser, chromium, type Page } from "playwright-core";
import en from "../src/i18n/messages/en.json";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const PAPER = "#ffffff";
const INK = "#171717";
const MUTED = "#525252";
const BRAND_INK = "#005575";
const WASH = "#d4f4f8";
const CYAN = "#0faced";
const CYAN_INK = "#041f2e";
const FONT = '"DejaVu Sans", Verdana, "Helvetica Neue", Arial, sans-serif';

const HEADLESS_SHELL = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);

/** Page titles and descriptions copied from the route metadata. */
export const COMPANY_PAGES = [
  {
    title: "Support",
    detail:
      "Contact ConPaws for help, questions about the beta, or to report a problem.",
  },
  {
    title: "Privacy Policy",
    detail:
      "See what ConPaws stores on your device and how we handle website, beta waitlist, and diagnostic data.",
  },
  {
    title: "Terms of Service",
    detail:
      "Read the terms for using the ConPaws app and website, including the beta.",
  },
  {
    title: "App updates",
    detail:
      "Check here for ConPaws release notes once they’re published. Join the beta waitlist for news about access.",
  },
] as const;

const PREVIEWS = ["browse.png", "plan.png", "reminders.png"] as const;
type Preview = (typeof PREVIEWS)[number];

export type OgCard = {
  file: string;
  title: string;
  accent: string | null;
  body: string | null;
  lines: string[];
  items: { title: string; detail: string }[];
  action: string | null;
  footnote: string | null;
  caption: string | null;
  preview: Preview | null;
};

export type PublishedConvention = {
  slug: string;
  name: string;
  city: string;
  dates: string;
};

const previewUris = new Map<Preview, string>();

function publicFile(path: string): string {
  return fileURLToPath(new URL(`../public/${path}`, import.meta.url));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** Path data of the official mark, taken verbatim from icon.svg. */
function markPaths(): string {
  const svg = readFileSync(
    fileURLToPath(new URL("../src/app/icon.svg", import.meta.url)),
    "utf8",
  );
  const body = svg.match(/<g\b[^>]*>([\s\S]*?)<\/g>/)?.[1];
  if (!body?.includes("<path")) {
    throw new Error("src/app/icon.svg no longer contains the mark's <g> paths");
  }
  return body;
}

function previewUri(name: Preview): string {
  const cached = previewUris.get(name);
  if (cached) return cached;
  const bytes = readFileSync(publicFile(`app-preview/${name}`));
  const uri = `data:image/png;base64,${bytes.toString("base64")}`;
  previewUris.set(name, uri);
  return uri;
}

export function staticCards(): OgCard[] {
  return [
    {
      file: "home.png",
      title: en.hero.title,
      accent: en.hero.titleAccent,
      body: en.hero.body,
      lines: [],
      items: [],
      action: en.nav.joinWaitlist,
      footnote: en.hero.platforms,
      caption: en.showcase.note,
      preview: "browse.png",
    },
    {
      file: "how.png",
      title: en.roles.hubTitle,
      accent: null,
      // The first sentence only. The role summaries stay on the page; a
      // share preview is too small for four paragraphs.
      body: firstSentence(en.roles.hubBody),
      lines: [],
      items: [],
      action: null,
      footnote: null,
      caption: en.showcase.note,
      preview: "plan.png",
    },
    {
      file: "schedules.png",
      title: en.catalog.indexTitle,
      accent: null,
      body: en.catalog.indexBody,
      lines: [],
      items: [],
      action: null,
      footnote: null,
      caption: null,
      preview: null,
    },
    {
      file: "company.png",
      title: "",
      accent: null,
      body: null,
      lines: COMPANY_PAGES.map((page) => page.title),
      items: [],
      action: null,
      footnote: null,
      caption: null,
      preview: null,
    },
  ];
}

export function conventionCard(convention: PublishedConvention): OgCard {
  return {
    file: `c/${convention.slug}.png`,
    title: convention.name,
    accent: null,
    body: null,
    lines: [convention.dates, convention.city].filter((line) => line !== ""),
    items: [],
    action: null,
    footnote: `conpaws.com/c/${convention.slug}`,
    caption: null,
    preview: null,
  };
}

function firstSentence(value: string): string {
  const end = value.indexOf(". ");
  return end === -1 ? value : value.slice(0, end + 1);
}

function titleClass(card: OgCard): string {
  const longest = Math.max(card.title.length, card.accent?.length ?? 0);
  if (longest > 70) return "tight";
  if (longest > 24) return "medium";
  return "";
}

export type OgPalette = {
  paper: string;
  ink: string;
  muted: string;
  brand: string;
  wash: string;
  accent: string;
  action: string;
  actionInk: string;
  actionBorder: string;
  shadow: string;
};

const CURRENT_PALETTE: OgPalette = {
  paper: PAPER,
  ink: INK,
  muted: MUTED,
  brand: BRAND_INK,
  wash: WASH,
  accent: CYAN,
  action: CYAN,
  actionInk: CYAN_INK,
  actionBorder: "0",
  shadow: "0 18px 40px -24px rgb(0 85 117 / 55%)",
};

export function cardMarkup(
  card: OgCard,
  palette: OgPalette = CURRENT_PALETTE,
): string {
  const heading = card.title
    ? `<h1 class="${titleClass(card)}">${escapeHtml(card.title)}${
        card.accent ? `<br /><span>${escapeHtml(card.accent)}</span>` : ""
      }</h1>`
    : "";
  const body = card.body ? `<p class="body">${escapeHtml(card.body)}</p>` : "";
  const lines = card.lines
    .map((line) => `<p class="line">${escapeHtml(line)}</p>`)
    .join("");
  const items =
    card.items.length > 0
      ? `<div class="items">${card.items
          .map(
            (item) =>
              `<section><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.detail)}</p></section>`,
          )
          .join("")}</div>`
      : "";
  const action = card.action
    ? `<p class="action">${escapeHtml(card.action)}</p>`
    : "";
  const footnote = card.footnote
    ? `<p class="footnote">${escapeHtml(card.footnote)}</p>`
    : "";
  const shot = card.preview
    ? `<aside class="shot"><div class="frame"><img alt="" src="${previewUri(card.preview)}" /></div>${
        card.caption ? `<p class="note">${escapeHtml(card.caption)}</p>` : ""
      }</aside>`
    : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0;
    width: ${OG_WIDTH}px;
    height: ${OG_HEIGHT}px;
    overflow: hidden;
    background: ${palette.paper};
    color: ${palette.ink};
    font-family: ${FONT};
  }
  .card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 400px;
    width: ${OG_WIDTH}px;
    height: ${OG_HEIGHT}px;
  }
  .card.solo { grid-template-columns: minmax(0, 1fr); }
  .copy {
    display: flex;
    min-width: 0;
    flex-direction: column;
    padding: 48px 40px 40px 56px;
  }
  .solo .copy { justify-content: center; padding: 64px 80px; }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand svg { display: block; flex: none; }
  .brand strong { font-size: 32px; letter-spacing: -0.03em; }
  .url {
    margin-left: auto;
    color: ${palette.muted};
    font-size: 18px;
  }
  .accent {
    width: 56px;
    height: 6px;
    margin-top: 22px;
    border-radius: 999px;
    background: ${palette.accent};
  }
  h1 {
    margin: 22px 0 0;
    font-size: 54px;
    font-weight: 800;
    letter-spacing: -0.035em;
    line-height: 1.02;
  }
  h1.medium { font-size: 44px; }
  h1.tight { font-size: 34px; }
  .solo h1 { font-size: 72px; }
  .solo h1.medium { font-size: 52px; }
  .solo h1.tight { font-size: 40px; }
  .solo .body { max-width: 40em; font-size: 32px; }
  h1 span { color: ${palette.brand}; }
  .body, .line {
    margin: 16px 0 0;
    max-width: 40rem;
    font-size: 24px;
    line-height: 1.35;
  }
  .body { color: ${palette.muted}; }
  .line { font-size: 28px; }
  .stack .line {
    margin-top: 14px;
    color: ${palette.ink};
    font-size: 48px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.08;
  }
  .items {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 22px 28px;
    margin-top: 26px;
  }
  .items h2 {
    margin: 0;
    font-size: 22px;
    letter-spacing: -0.02em;
  }
  .items p {
    margin: 4px 0 0;
    color: ${palette.muted};
    font-size: 18px;
    line-height: 1.35;
  }
  .solo .items { gap: 32px 40px; margin-top: 36px; }
  .solo .items h2 { font-size: 30px; }
  .solo .items p { font-size: 20px; line-height: 1.4; }
  .action {
    align-self: flex-start;
    margin: 26px 0 0;
    padding: 0 26px;
    border-radius: 14px;
    border: ${palette.actionBorder};
    background: ${palette.action};
    color: ${palette.actionInk};
    font-size: 22px;
    font-weight: 800;
    line-height: 56px;
  }
  .footnote {
    margin: 16px 0 0;
    color: ${palette.muted};
    font-size: 20px;
  }
  .shot {
    position: relative;
    overflow: hidden;
    background: ${palette.wash};
  }
  .frame {
    position: absolute;
    top: 28px;
    right: 32px;
    left: 32px;
    bottom: 78px;
    overflow: hidden;
    border-radius: 28px;
    background: ${palette.paper};
    box-shadow: ${palette.shadow};
  }
  .frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top center;
  }
  .note {
    position: absolute;
    right: 24px;
    bottom: 16px;
    left: 24px;
    margin: 0;
    color: ${palette.muted};
    font-size: 15px;
    line-height: 1.3;
  }
</style>
</head>
<body>
<article class="card${card.preview ? "" : " solo"}${
    !card.preview && card.title === "" && card.lines.length > 0 ? " stack" : ""
  }">
  <div class="copy">
    <header class="brand">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="35 34 130 130" width="52" height="52" aria-hidden="true">
        <g fill="${palette.brand}">${markPaths()}</g>
      </svg>
      <strong>ConPaws</strong>
      <span class="url">conpaws.com</span>
    </header>
    <div class="accent"></div>
    ${heading}
    ${body}
    ${lines}
    ${items}
    ${action}
    ${footnote}
  </div>
  ${shot}
</article>
</body>
</html>`;
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

function requiredString(value: unknown, label: string, max: number): string {
  if (
    typeof value !== "string" ||
    hasControlCharacter(value) ||
    value.length > max
  ) {
    throw new Error(`${label} must be a string of at most ${max} characters.`);
  }
  return value;
}

export function parseConventions(raw: string): PublishedConvention[] {
  let data: unknown;
  try {
    data = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Conventions input must be a JSON list.");
  }
  if (!Array.isArray(data)) {
    throw new Error("Conventions input must be a JSON list.");
  }
  const seen = new Set<string>();
  return data.map((row, index) => {
    if (!row || typeof row !== "object") {
      throw new Error(`Convention ${index} is not an object.`);
    }
    const record = row as Record<string, unknown>;
    const slug = requiredString(record.slug, `Convention ${index} slug`, 96);
    if (slug.length < 2 || !PUBLIC_CATALOG_SLUG.test(slug)) {
      throw new Error(
        `Convention ${index} slug must be 2–96 lowercase letters, numbers, and hyphens.`,
      );
    }
    if (seen.has(slug)) throw new Error(`Duplicate convention slug: ${slug}`);
    seen.add(slug);
    const name = requiredString(record.name, `Convention ${slug} name`, 200);
    if (name.trim() === "") {
      throw new Error(`Convention ${slug} is missing a name.`);
    }
    const city = requiredString(record.city, `Convention ${slug} city`, 200);
    const dates = requiredString(record.dates, `Convention ${slug} dates`, 200);
    return { slug, name, city, dates };
  });
}

export function parseGenerateOgArgs(argv: readonly string[]): {
  conventions: string | null;
} {
  let conventions: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "--conventions") {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(
          "Usage: bun apps/web/scripts/generate-og.ts --conventions <file|->",
        );
      }
      if (conventions !== null) {
        throw new Error("Pass one conventions file.");
      }
      conventions = value;
      index += 1;
      continue;
    }
    if (arg.startsWith("-")) throw new Error(`Unknown argument: ${arg}`);
    if (conventions !== null) throw new Error("Pass one conventions file.");
    conventions = arg;
  }
  return { conventions };
}

async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch {
    return await chromium.launch({ executablePath: HEADLESS_SHELL });
  }
}

async function writeCard(page: Page, card: OgCard) {
  const out = card.file.startsWith("c/")
    ? publicFile(`og/${card.file}`)
    : publicFile(`og/${card.file}`);
  mkdirSync(join(out, ".."), { recursive: true });
  await page.setContent(cardMarkup(card), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(
    out,
    await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT },
    }),
  );
  console.log(`wrote ${out}`);
  return out;
}

function writeConventionList() {
  const dir = publicFile("og/c");
  const slugs = existsSync(dir)
    ? readdirSync(dir)
        .filter(
          (name) =>
            name.endsWith(".png") &&
            PUBLIC_CATALOG_SLUG.test(name.slice(0, -4)),
        )
        .map((name) => name.slice(0, -4))
        .sort()
    : [];
  const file = fileURLToPath(
    new URL("../src/lib/og-cards.ts", import.meta.url),
  );
  writeFileSync(
    file,
    `/** Slugs with a file at /og/c/{slug}.png. Rewritten by scripts/generate-og.ts. */\nexport const GENERATED_CONVENTION_CARDS = ${JSON.stringify(slugs)} as const;\n`,
  );
  console.log(`wrote ${file}`);
}

async function readConventions(source: string): Promise<PublishedConvention[]> {
  if (source !== "-") return parseConventions(readFileSync(source, "utf8"));
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return parseConventions(Buffer.concat(chunks).toString("utf8"));
}

async function main() {
  const { conventions: source } = parseGenerateOgArgs(process.argv.slice(2));
  const cards = staticCards();
  if (source !== null) {
    cards.push(...(await readConventions(source)).map(conventionCard));
  }
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({
      viewport: { width: OG_WIDTH, height: OG_HEIGHT },
      deviceScaleFactor: 1,
    });
    let home: string | null = null;
    for (const card of cards) {
      const written = await writeCard(page, card);
      if (card.file === "home.png") home = written;
    }
    if (home) {
      const legacy = publicFile("og.png");
      copyFileSync(home, legacy);
      console.log(`wrote ${legacy}`);
    }
    writeConventionList();
  } finally {
    await browser.close();
  }
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("generate-og.ts")) await main();
