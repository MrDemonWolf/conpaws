// Review boards only. Four homepage layouts, each in light and dark.
// Does not change the live site.
//   bun apps/web/scripts/design-ideas.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const OUT = join(homedir(), "Desktop", "conpaws-design-ideas");
const WIDTH = 1280;
const HEADLESS_SHELL = join(
  homedir(),
  "Library/Caches/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-mac-arm64/chrome-headless-shell",
);

function publicFile(name: string): string {
  return fileURLToPath(new URL(`../public/${name}`, import.meta.url));
}

function markPaths(): string {
  const svg = readFileSync(
    fileURLToPath(new URL("../src/app/icon.svg", import.meta.url)),
    "utf8",
  );
  const body = svg.match(/<g\b[^>]*>([\s\S]*?)<\/g>/)?.[1];
  if (!body) throw new Error("icon.svg mark is missing");
  return body;
}

const mark = markPaths();
function dataUri(file: string): string {
  return `data:image/png;base64,${readFileSync(file).toString("base64")}`;
}

const lightShot = dataUri(publicFile("app-preview/browse.png"));
const darkShot = dataUri(publicFile("app-preview/browse-dark.png"));

type Mode = "light" | "dark";

function tokens(mode: Mode) {
  if (mode === "light") {
    return {
      paper: "#ffffff",
      ink: "#171717",
      muted: "#525252",
      line: "#e6e6e6",
      wash: "#f4f4f5",
      button: "#0faced",
      buttonInk: "#041f2e",
      mark: "#171717",
      shot: lightShot,
    };
  }
  return {
    paper: "#0a0a0a",
    ink: "#f5f5f5",
    muted: "#a3a3a3",
    line: "#2a2a2a",
    wash: "#161616",
    button: "#0faced",
    buttonInk: "#041f2e",
    mark: "#f5f5f5",
    shot: darkShot,
  };
}

function logo(fill: string): string {
  return `<svg viewBox="35 34 130 130" width="36" height="36" aria-hidden="true"><g fill="${fill}">${mark}</g></svg>`;
}

function brand(t: ReturnType<typeof tokens>): string {
  return `<header class="brand">${logo(t.mark)}<strong>ConPaws</strong><span>conpaws.com</span></header>`;
}

function button(t: ReturnType<typeof tokens>): string {
  return `<a class="go">Join waitlist</a><p class="fine">In development · iOS &amp; Android</p>`;
}

function phone(t: ReturnType<typeof tokens>): string {
  return `<div class="device"><img alt="" src="${t.shot}" /></div><p class="fine center">In-development app preview. Fictional data.</p>`;
}

function sessions(t: ReturnType<typeof tokens>): string {
  const rows = [
    ["7:00 PM", "Convention Photography 101", "Game Hall"],
    ["7:00 PM", "Costume Crafting 101", "Game Hall"],
    ["8:00 PM", "Fursuit Care 101", "Game Hall"],
  ];
  return `<ol class="day">${rows
    .map(
      ([time, title, room], index) =>
        `<li><time>${time}</time><div><strong>${title}</strong><em>${room}</em></div><span class="star${index === 2 ? " on" : ""}"></span></li>`,
    )
    .join("")}</ol>`;
}

const ideas: { file: string; name: string; note: string; body: (mode: Mode) => string }[] =
  [
    {
      file: "1-phone",
      name: "1 · The phone is the page",
      note: "Headline on the left. A real phone frame on the right. The pills change the screen inside the frame.",
      body: (mode) => {
        const t = tokens(mode);
        return `${brand(t)}
          <div class="split">
            <div>
              <h1>Your con weekend, even when the Wi-Fi drops.</h1>
              <p class="lead">Star the panels you want. The plan and the reminders stay on your phone, with no account.</p>
              ${button(t)}
            </div>
            <div>${phone(t)}</div>
          </div>`;
      },
    },
    {
      file: "2-day",
      name: "2 · The schedule is the page",
      note: "No phone picture. The first thing you see is a day of panels you can star.",
      body: (mode) => {
        const t = tokens(mode);
        return `${brand(t)}
          <div class="split">
            <div>
              <h1>Your con weekend, even when the Wi-Fi drops.</h1>
              <p class="lead">Star the panels you want. The plan and the reminders stay on your phone, with no account.</p>
              ${button(t)}
            </div>
            <div>
              <p class="kicker">Friday, Nov 6 · fictional</p>
              ${sessions(t)}
            </div>
          </div>`;
      },
    },
    {
      file: "3-badge",
      name: "3 · Badge first",
      note: "The waitlist badge is the object. The schedule is a short list under the promise.",
      body: (mode) => {
        const t = tokens(mode);
        return `${brand(t)}
          <div class="split">
            <div class="badge">
              <div class="clip"></div>
              <div class="cardface">
                ${logo(t.mark)}
                <b>0001</b>
                <small>Your badge</small>
              </div>
            </div>
            <div>
              <h1>Your con weekend, even when the Wi-Fi drops.</h1>
              <p class="lead">Star the panels you want. The plan and the reminders stay on your phone, with no account.</p>
              ${button(t)}
              ${sessions(t)}
            </div>
          </div>`;
      },
    },
    {
      file: "4-chapters",
      name: "4 · Three jobs, no pictures",
      note: "Browse, My plan, and Reminders are three short columns. The phone stays off the first screen.",
      body: (mode) => {
        const t = tokens(mode);
        return `${brand(t)}
          <h1 class="solo">Your con weekend, even when the Wi-Fi drops.</h1>
          <div class="chapters">
            <section><h2>Browse</h2><p>See the whole convention, room by room.</p></section>
            <section><h2>My plan</h2><p>Keep the panels you starred in one list.</p></section>
            <section><h2>Reminders</h2><p>Get a nudge before a panel, offline.</p></section>
          </div>
          ${button(t)}`;
      },
    },
  ];

function frame(name: string, note: string, mode: Mode, inner: string): string {
  const t = tokens(mode);
  return `<section class="frame" style="--paper:${t.paper};--ink:${t.ink};--muted:${t.muted};--line:${t.line};--wash:${t.wash};--button:${t.button};--button-ink:${t.buttonInk}">
    <p class="tag">${mode === "light" ? "Light" : "Dark"}</p>
    ${inner}
  </section>`;
}

function boardHtml(idea: (typeof ideas)[number]): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #111; color: #f5f5f5; font-family: "Avenir Next", "Segoe UI", sans-serif; }
  .label { padding: 28px 36px 8px; }
  h1.board { margin: 0; font-size: 28px; letter-spacing: -0.03em; }
  .label p { margin: 6px 0 0; color: #bdbdbd; font-size: 16px; }
  .frame { background: var(--paper); color: var(--ink); padding: 36px 48px 42px; }
  .tag { margin: 0 0 18px; color: var(--muted); font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand strong { font-size: 18px; letter-spacing: -0.03em; }
  .brand span { margin-left: auto; color: var(--muted); font-size: 14px; }
  .split { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 36px; align-items: center; margin-top: 28px; }
  h1 { margin: 0; max-width: 12ch; font-size: 52px; line-height: 0.98; letter-spacing: -0.04em; }
  h1.solo { max-width: 16ch; margin-top: 28px; font-size: 64px; }
  .lead { max-width: 36ch; margin: 16px 0 0; color: var(--muted); font-size: 18px; line-height: 1.4; }
  .go { display: inline-block; margin-top: 22px; padding: 0 22px; border-radius: 12px; background: var(--button); color: var(--button-ink); font-size: 16px; font-weight: 700; line-height: 48px; text-decoration: none; }
  .fine { margin: 10px 0 0; color: var(--muted); font-size: 14px; }
  .fine.center { text-align: center; }
  .device { width: 230px; margin: 0 auto; padding: 10px; border-radius: 32px; background: #111; box-shadow: 0 18px 40px -28px rgb(0 0 0 / 50%); }
  .device img { display: block; width: 100%; height: 460px; object-fit: cover; object-position: top; border-radius: 24px; }
  .kicker { margin: 0 0 8px; color: var(--muted); font-size: 14px; }
  .day { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line); }
  .day li { display: grid; grid-template-columns: 5.5rem 1fr 28px; gap: 12px; align-items: center; padding: 14px 0; border-bottom: 1px solid var(--line); }
  .day time { font-size: 14px; font-weight: 650; }
  .day strong { display: block; font-size: 16px; }
  .day em { color: var(--muted); font-style: normal; font-size: 14px; }
  .star { width: 16px; height: 16px; border: 1.5px solid var(--muted); border-radius: 3px; transform: rotate(45deg); }
  .star.on { background: var(--button); border-color: var(--button); }
  .badge { display: flex; flex-direction: column; align-items: center; }
  .clip { width: 54px; height: 16px; border-radius: 8px 8px 0 0; background: var(--line); }
  .cardface { display: flex; width: 220px; height: 300px; flex-direction: column; align-items: center; justify-content: center; gap: 8px; border-radius: 18px; background: var(--wash); }
  .cardface b { font-size: 64px; letter-spacing: -0.04em; }
  .cardface small { color: var(--muted); font-size: 14px; }
  .chapters { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 18px; margin-top: 28px; }
  .chapters section { padding: 18px; border-top: 3px solid var(--ink); }
  .chapters h2 { margin: 0; font-size: 22px; }
  .chapters p { margin: 8px 0 0; color: var(--muted); font-size: 16px; line-height: 1.4; }
</style>
</head>
<body>
  <div class="label"><h1 class="board">${idea.name}</h1><p>${idea.note}</p></div>
  ${frame(idea.name, idea.note, "light", idea.body("light"))}
  ${frame(idea.name, idea.note, "dark", idea.body("dark"))}
</body>
</html>`;
}

const browser = await chromium
  .launch()
  .catch(() => chromium.launch({ executablePath: HEADLESS_SHELL }));
try {
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: 900 },
    deviceScaleFactor: 1,
  });
  mkdirSync(OUT, { recursive: true });
  for (const idea of ideas) {
    await page.setContent(boardHtml(idea), { waitUntil: "load" });
    const file = join(OUT, `${idea.file}.png`);
    writeFileSync(file, await page.screenshot({ type: "png", fullPage: true }));
    console.log(file);
  }
} finally {
  await browser.close();
}
