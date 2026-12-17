// Rendered layout check for the website: every page at phone, tablet and
// desktop widths, and every page with simulated 200% text.
//
//   bun run --filter @conpaws/web preview        # local Worker on 8789
//   bun apps/web/scripts/overflow.ts http://127.0.0.1:8789
//
// e2e.ts only fetches HTML, so it cannot see a heading word wider than the
// viewport (the Norwegian hero did exactly that) or a Dutch feature label cut
// off by its card. This loads each page in headless Chromium and fails when
//
//   - the document scrolls sideways,
//   - visible text is clipped by an overflow-hidden or overflow-clip ancestor,
//   - a link, button, summary or label is narrower or shorter than its text,
//   - the #features anchor lands under the sticky header,
//
// first with the page as served, then with the language list and the mobile
// drawer open in turn, so the translated header strings
// are measured too. 200% text follows WCAG 1.4.4 and the repo's large-text
// rule; Chromium has no text-only zoom, so every element's computed font size
// is doubled inline, which leaves rem spacing alone the way text zoom does.
// The appearance, no-script, skip-link, fragment and keyboard sections cover
// behaviour that only exists after hydration. Needs Playwright's Chromium:
// `bunx playwright-core install chromium-headless-shell` once per machine.
import assert from "node:assert/strict";
import { chromium, type Page } from "playwright-core";
import { prepareTextScale } from "../../../scripts/layout";
import { LOCALE_CODES } from "../src/i18n/config";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:8789");
assert(
  ["localhost", "127.0.0.1"].includes(origin.hostname),
  "Run against a local preview.",
);

const WIDTHS = [320, 375, 768, 1024, 1280];
const TEXT_SCALE_WIDTHS = [320, 1024];
const localePaths = LOCALE_CODES.map((locale) =>
  locale === "en" ? "/" : `/${locale}`,
);
const paths = [
  ...localePaths,
  "/privacy",
  "/terms",
  "/support",
  "/updates",
  "/confirmed",
  "/design-system",
];
/** True once site-header-menu.tsx has published the header's real height. */
const headerMeasured = () => {
  const header = document.querySelector("header");
  if (!header) return true;
  const published = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(
      "--site-header-height",
    ),
  );
  return Math.abs(published - header.getBoundingClientRect().height) < 1;
};

/** Let CSS transitions finish before measuring. */
const settle = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );

/**
 * Walk the visible text under `rootSelector` and report text that an
 * overflow-hidden ancestor clips, or that is wider or taller than the link,
 * button, summary or label it belongs to. Also reports sideways scrolling of
 * the document (root is body) or of any scroll container under the root.
 */
const measureText = (page: Page, rootSelector: string) =>
  page.evaluate((rootSelector) => {
    const describe = (element: Element) => {
      const tag = element.tagName.toLowerCase();
      const name = element.id
        ? `#${element.id}`
        : element.classList[0]
          ? `.${element.classList[0]}`
          : "";
      const landmark = element.closest("section[id], dialog, header, footer");
      const where =
        landmark && landmark !== element
          ? ` in ${landmark.tagName.toLowerCase()}${landmark.id ? `#${landmark.id}` : ""}`
          : "";
      return `${tag}${name}${where}`;
    };
    const root = Array.from(
      document.querySelectorAll<HTMLElement>(rootSelector),
    ).find(
      (element) =>
        element.getClientRects().length > 0 &&
        getComputedStyle(element).visibility !== "hidden",
    );
    if (!root)
      return { scrolls: false, offenders: [`missing ${rootSelector}`] };
    const scrolls =
      root === document.body
        ? document.documentElement.scrollWidth >
          document.documentElement.clientWidth
        : [root, ...root.querySelectorAll<HTMLElement>("*")].some(
            (pane) =>
              /^(auto|scroll)$/.test(getComputedStyle(pane).overflowY) &&
              pane.scrollWidth > pane.clientWidth + 1,
          );
    const offenders: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && offenders.length < 8) {
      const node = walker.currentNode;
      const element = node.parentElement;
      if (!element || !node.textContent?.trim()) continue;
      if (
        element.closest("script, style, .sr-only, dialog:not([open])") ||
        getComputedStyle(element).visibility === "hidden"
      )
        continue;
      const details = element.closest("details:not([open])");
      if (details && !details.querySelector("summary")?.contains(element))
        continue;
      const control = element.closest("a, button, summary, label");
      const decoration = element.closest('[aria-hidden="true"]');
      if (decoration && !control?.contains(decoration)) continue;
      const range = document.createRange();
      // A last letter can wrap to a line of its own without causing overflow.
      // The English heading fits whole words even at 320px with doubled text.
      if (element.closest("#hero-title:lang(en)")) {
        for (const word of node.textContent.matchAll(/\S+/g)) {
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const lines = new Set(
            Array.from(range.getClientRects(), (rect) => Math.round(rect.top)),
          );
          if (lines.size > 1) offenders.push(`hero splits “${word[0]}”`);
        }
      }
      range.selectNodeContents(node);
      const fragments = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0,
      );
      if (!fragments.length) continue;
      // Range rects measure the glyph content area, which overhangs a line
      // box whose line-height is tighter than the font's natural spacing (the
      // wordmark at 1.15 overhangs by 0.7px at 24px and 1.4px at 48px). Allow
      // exactly that much vertically; nothing is clipped or spilling there.
      const lineHeight = Number.parseFloat(
        getComputedStyle(element).lineHeight,
      );
      const slack = (text: DOMRect) =>
        1 +
        (Number.isNaN(lineHeight)
          ? 0
          : Math.max(0, (text.height - lineHeight) / 2));
      const exceedsX = (text: DOMRect, box: DOMRect) =>
        text.left < box.left - 1 || text.right > box.right + 1;
      const exceedsY = (text: DOMRect, box: DOMRect) =>
        text.top < box.top - slack(text) ||
        text.bottom > box.bottom + slack(text);
      const label = node.textContent.trim().slice(0, 48);
      let scrollX = false;
      let scrollY = false;
      let parent: Element | null = element;
      while (parent) {
        const style = getComputedStyle(parent);
        const rect = parent.getBoundingClientRect();
        const clipX = !scrollX && /^(hidden|clip)$/.test(style.overflowX);
        const clipY = !scrollY && /^(hidden|clip)$/.test(style.overflowY);
        if (
          fragments.some(
            (text) =>
              (clipX && exceedsX(text, rect)) ||
              (clipY && exceedsY(text, rect)),
          )
        ) {
          offenders.push(`${describe(parent)} clips "${label}"`);
          break;
        }
        scrollX ||= /^(auto|scroll)$/.test(style.overflowX);
        scrollY ||= /^(auto|scroll)$/.test(style.overflowY);
        parent = parent.parentElement;
      }
      if (control) {
        const rect = control.getBoundingClientRect();
        if (
          fragments.some((text) => exceedsX(text, rect) || exceedsY(text, rect))
        )
          offenders.push(`${describe(control)} is smaller than "${label}"`);
      }
    }
    return { scrolls, offenders };
  }, rootSelector);

/** The two preferences stay together, with no second copy in navigation. */
const measureHeaderControls = (page: Page) =>
  page.getByRole("banner").evaluate((header) => {
    const language = header.querySelector("details[data-lang-menu] > summary");
    const theme = header.querySelector("details[data-theme-menu] > summary");
    const menu = header.querySelector('button[aria-haspopup="dialog"]');
    if (!language || !theme || !menu)
      throw new Error("Missing header controls");
    const issues: string[] = [];
    if (header.querySelector("dialog :is(details, select)"))
      issues.push("drawer duplicates the header preferences");
    if (
      !language.getAttribute("aria-label") ||
      !theme.getAttribute("aria-label")
    )
      issues.push("header preference is missing its accessible label");
    if (!menu.getAttribute("aria-label") || menu.textContent?.trim())
      issues.push(
        "menu should have an accessible name and only a visible icon",
      );
    const controls = [language, theme];
    if (menu.getClientRects().length) controls.push(menu);
    const boxes = controls.map((control) => control.getBoundingClientRect());
    for (const [index, box] of boxes.entries()) {
      if (box.width < 44 || box.height < 44)
        issues.push("header target is smaller than 44px");
      const previous = boxes[index - 1];
      if (
        previous &&
        (Math.abs(previous.top - box.top) > 2 || previous.right > box.left)
      )
        issues.push("header controls overlap or split across rows");
      if (
        !controls[index]?.contains(
          document.elementFromPoint(
            box.x + box.width / 2,
            box.y + box.height / 2,
          ),
        )
      )
        issues.push("header control is covered");
    }
    return issues;
  });

const browser = await chromium.launch();
const failures: string[] = [];
try {
  const fallback = await browser.newPage({
    javaScriptEnabled: false,
    colorScheme: "light",
  });
  await fallback.goto(origin.toString(), { waitUntil: "load" });
  assert(
    await fallback.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
    "Before JavaScript, the server must keep the dark fallback",
  );
  assert.equal(
    await fallback.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    ),
    "rgb(0, 0, 0)",
    "The fallback canvas must be dark before theme hydration",
  );
  await fallback.close();

  // Without JavaScript the expanded <noscript> menu lives inside the header,
  // which must then flow with the page instead of covering half a phone.
  const noScript = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 812 },
  });
  await noScript.goto(origin.toString(), { waitUntil: "load" });
  assert.equal(
    await noScript.evaluate(() => {
      const header = document.querySelector("header");
      if (!header) throw new Error("Missing site header");
      return getComputedStyle(header).position;
    }),
    "static",
    "Without JavaScript the header must not stick",
  );
  assert(
    !(await noScript
      .getByRole("button", { name: "Open navigation" })
      .isVisible()),
    "Without JavaScript only the expanded navigation should be available",
  );
  const staticLanguages = noScript.locator("header details[data-lang-menu]");
  await staticLanguages.locator("summary").click();
  assert.equal(
    await staticLanguages.locator("a[data-locale]").count(),
    LOCALE_CODES.length,
  );
  assert(
    await staticLanguages.getByRole("link", { name: "日本語" }).isVisible(),
  );
  assert.equal(
    await staticLanguages
      .locator('a[aria-current="true"]')
      .getAttribute("lang"),
    "en",
  );
  // Without hydration the disclosure stays open when focus leaves it.
  // Check hit targets, since an overlaid link can still be "visible".
  const focusedLinkIsClear = () =>
    noScript.evaluate(() => {
      const link = document.activeElement;
      if (!(link instanceof HTMLAnchorElement)) return false;
      const { x, y, width, height } = link.getBoundingClientRect();
      return link.contains(
        document.elementFromPoint(x + width / 2, y + height / 2),
      );
    });
  await staticLanguages.locator("a[data-locale]").last().focus();
  assert(await focusedLinkIsClear(), "The last language must clear the hero");
  await noScript.keyboard.press("Tab");
  assert(
    await noScript.locator("header nav a:focus:not([data-locale])").count(),
    "Tab from languages must reach the fallback navigation",
  );
  assert(
    await focusedLinkIsClear(),
    "The language list must not cover navigation",
  );
  await noScript.close();

  const appearance = await browser.newPage({
    colorScheme: "dark",
    viewport: { width: 375, height: 812 },
  });
  appearance.on("pageerror", (error) => {
    failures.push(`Appearance startup: ${error.message}`);
  });
  await appearance.goto(origin.toString(), { waitUntil: "load" });
  for (const colorScheme of ["dark", "light", "dark"] as const) {
    await appearance.emulateMedia({ colorScheme });
    await appearance.waitForFunction(
      (theme) => document.documentElement.classList.contains(theme),
      colorScheme,
    );
    assert.equal(
      await appearance.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      ),
      colorScheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)",
      "The hydrated page must follow system appearance changes",
    );
    const glass = await appearance.evaluate(() => {
      const header = document.querySelector("header");
      if (!header) throw new Error("Missing site header");
      const style = getComputedStyle(header);
      return {
        background: style.backgroundColor,
        supported:
          CSS.supports(
            "background",
            "color-mix(in srgb, black 85%, transparent)",
          ) &&
          (CSS.supports("backdrop-filter", "blur(1px)") ||
            CSS.supports("-webkit-backdrop-filter", "blur(1px)")),
        filter:
          style.backdropFilter ||
          style.getPropertyValue("-webkit-backdrop-filter"),
      };
    });
    assert.equal(glass.filter, glass.supported ? "blur(18px)" : "none");
    const solid =
      colorScheme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)";
    if (glass.supported) assert.match(glass.background, /(?:,|\/)\s*0\.95\)$/);
    else assert.equal(glass.background, solid);
    for (const preference of [
      { contrast: "more" },
      { contrast: "no-preference", forcedColors: "active" },
    ] as const) {
      await appearance.emulateMedia(preference);
      const opaque = await appearance.locator("header").evaluate((header) => {
        const style = getComputedStyle(header);
        return {
          filter:
            style.backdropFilter ||
            style.getPropertyValue("-webkit-backdrop-filter"),
          background: style.backgroundColor,
          canvas: getComputedStyle(document.documentElement).backgroundColor,
        };
      });
      assert.equal(
        opaque.filter,
        "none",
        "Accessibility preferences remove blur",
      );
      assert.equal(
        opaque.background,
        "forcedColors" in preference ? opaque.canvas : solid,
        "The homepage keeps the solid page background or the forced system canvas",
      );
    }
    await appearance.emulateMedia({
      contrast: "no-preference",
      forcedColors: "none",
    });
  }

  const themeMenu = appearance.locator("header details[data-theme-menu]");
  const themeSummary = themeMenu.locator("summary");
  await themeSummary.click();
  await themeMenu.getByRole("option", { name: "Light" }).click();
  await appearance.waitForFunction(() =>
    document.documentElement.classList.contains("light"),
  );
  await appearance.reload({ waitUntil: "load" });
  await appearance.waitForFunction(
    () =>
      document.querySelector(
        'header [data-theme-menu] [role="option"][aria-selected="true"]',
      )?.textContent === "Light",
  );
  assert.equal(
    await themeMenu
      .locator('[role="option"][aria-selected="true"]')
      .textContent(),
    "Light",
    "The choice survives reload",
  );
  assert(
    await appearance.evaluate(() =>
      document.documentElement.classList.contains("light"),
    ),
    "An explicit choice overrides the dark system preference",
  );
  await themeSummary.click();
  await themeMenu.getByRole("option", { name: "System" }).click();
  await appearance.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  await appearance.setViewportSize({ width: 1280, height: 800 });
  const languages = appearance.locator("header details[data-lang-menu]");
  await languages.locator("summary").click();
  await languages.locator("a[data-locale]").last().press("Tab");
  assert.equal(
    await languages.getAttribute("open"),
    null,
    "Tab past the last language closes the list without trapping focus",
  );
  assert(
    await themeSummary.evaluate(
      (element) => document.activeElement === element,
    ),
  );
  await languages.locator("summary").click();
  await appearance.locator("header").click({ position: { x: 2, y: 2 } });
  assert.equal(
    await languages.getAttribute("open"),
    null,
    "Outside clicks close languages",
  );
  await appearance.close();

  const layouts = [
    ...WIDTHS.map((width) => ({ width, textScale: 1, paths })),
    ...TEXT_SCALE_WIDTHS.map((width) => ({
      width,
      textScale: 2,
      paths,
    })),
  ];
  for (const layout of layouts) {
    const page = await browser.newPage({
      viewport: { width: layout.width, height: 800 },
      // The hero's rise animation moves text by 18px for 0.7s; measured
      // rects must not depend on when the snapshot lands inside that.
      reducedMotion: "reduce",
    });
    // Pages load in well under a second locally; a hung load should be
    // recorded against its page, not abort the whole run after 30s. A dead
    // preview still fails fast: three unloadable pages in a row end the run
    // instead of burning CI's job timeout one page at a time.
    page.setDefaultTimeout(10_000);
    let unloadable = 0;
    for (const path of layout.paths) {
      const label = `${layout.width}px ${layout.textScale * 100}% text ${path}`;
      const problems: string[] = [];
      try {
        // Not "networkidle": Turnstile and the service worker keep polling.
        await page
          .goto(new URL(path, origin).toString(), { waitUntil: "load" })
          .then(
            () => {
              unloadable = 0;
            },
            (error: unknown) => {
              if (++unloadable >= 3)
                throw new Error(
                  `${path} and the two pages before it never loaded; is the preview up?`,
                );
              throw error;
            },
          );
        await page.evaluate(prepareTextScale, layout.textScale);
        await page.waitForFunction(headerMeasured).catch(() => {
          throw new Error(
            "--site-header-height never matched the header height (did the header hydrate?)",
          );
        });

        const closed = await measureText(page, "body");
        if (closed.scrolls) problems.push("page scrolls horizontally");
        problems.push(...closed.offenders);
        if (
          await page.evaluate(() => {
            const target = document.getElementById("features");
            const header = document.querySelector("header");
            if (!target || !header) return false;
            target.scrollIntoView({ block: "start", behavior: "instant" });
            return (
              target.getBoundingClientRect().top <
              header.getBoundingClientRect().bottom - 1
            );
          })
        )
          problems.push("#features lands under the sticky header");

        problems.push(...(await measureHeaderControls(page)));
        const language = page.locator("header details[data-lang-menu]");
        const globe = language.locator("summary");
        await globe.click();
        await settle(page);
        const panel = await measureText(page, "header details[data-lang-menu]");
        if (panel.scrolls) problems.push("language menu scrolls horizontally");
        problems.push(
          ...panel.offenders.map((text) => `language menu: ${text}`),
        );
        assert(
          await language.locator("nav").evaluate((list) => {
            const bounds = list.getBoundingClientRect();
            return (
              bounds.left >= 0 &&
              bounds.right <= innerWidth &&
              bounds.bottom <= innerHeight &&
              list.clientHeight >= 44 &&
              Array.from(list.querySelectorAll("a")).every(
                (link) => link.getBoundingClientRect().height >= 44,
              )
            );
          }),
          "The scrollable language list stays in view and keeps its touch targets",
        );
        await page.keyboard.press("Escape");
        assert.equal(
          await language.getAttribute("open"),
          null,
          "Escape closes the language menu",
        );
        assert(
          await globe.evaluate((trigger) => document.activeElement === trigger),
          "Escape returns focus to the globe",
        );

        const menuTrigger = page.locator(
          'header button[aria-haspopup="dialog"]',
        );
        if (await menuTrigger.isVisible()) {
          await menuTrigger.click();
          await settle(page);
          const open = await measureText(page, "header dialog[open]");
          if (open.scrolls) problems.push("menu scrolls horizontally");
          problems.push(...open.offenders.map((text) => `menu open: ${text}`));
          await page.keyboard.press("Escape");
          await page
            .locator("header dialog[open]")
            .waitFor({ state: "hidden" });
        } else {
          assert.equal(
            await page
              .locator('header button[aria-haspopup="dialog"]:visible')
              .count(),
            0,
            "Desktop has no mobile menu",
          );
        }
      } catch (error) {
        problems.push(error instanceof Error ? error.message : String(error));
      }
      if (problems.length) failures.push(`${label}: ${problems.join("; ")}`);
      if (unloadable >= 3) throw new Error(failures.at(-1));
    }
    await page.close();
  }

  // A fresh navigation to a fragment scrolls before hydration with the CSS
  // fallback offset; site-header-menu.tsx re-applies it once the real header
  // height is known. Locales whose header wraps are the ones that regress.
  for (const [width, path] of [
    [1024, "/uk"],
    [1024, "/es-419"],
    [375, "/fi"],
  ] as const) {
    const fresh = await browser.newPage({
      viewport: { width, height: 800 },
      reducedMotion: "reduce",
    });
    await fresh.goto(new URL(`${path}#features`, origin).toString(), {
      waitUntil: "load",
    });
    await fresh.waitForFunction(headerMeasured);
    const gap = await fresh.evaluate(() => {
      const target = document.getElementById("features");
      const header = document.querySelector("header");
      if (!target || !header) throw new Error("Missing #features or header");
      return (
        target.getBoundingClientRect().top -
        header.getBoundingClientRect().bottom
      );
    });
    if (gap < 0)
      failures.push(
        `${width}px ${path}#features: fresh navigation lands ${Math.round(-gap)}px under the sticky header`,
      );
    await fresh.close();
  }

  // The redesigned header and manual preview selector must remain keyboard
  // usable after hydration, not merely fit in the server-rendered page.
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await page.goto(origin.toString(), { waitUntil: "load" });
  await page.waitForFunction(headerMeasured);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash === "#main");
  assert(
    (await page.evaluate(() => {
      const main = document.getElementById("main");
      const header = document.querySelector("header");
      if (!main || !header) throw new Error("Missing #main or header");
      return (
        main.getBoundingClientRect().top - header.getBoundingClientRect().bottom
      );
    })) >= 0,
    "Skip to content must land below the sticky header",
  );
  const menu = page.getByRole("button", { name: "Open navigation" });
  const dialog = page.getByRole("dialog", { name: "Menu", exact: true });
  const language = page.locator("header details[data-lang-menu]");
  const globe = language.locator("summary");
  const mobileTheme = page.locator("header details[data-theme-menu]");
  const mobileAppearance = mobileTheme.locator("summary");
  await globe.press("Enter");
  assert(await language.locator("nav").isVisible(), "Enter opens languages");
  await page.keyboard.press("Escape");
  assert.equal(await language.getAttribute("open"), null);
  await page.keyboard.press("Tab");
  assert(
    await mobileAppearance.evaluate((element) => {
      return (
        document.activeElement === element &&
        Number.parseFloat(getComputedStyle(element).outlineWidth) >= 2
      );
    }),
    "Tab from language reaches the theme picker with visible focus",
  );
  await mobileAppearance.click();
  await mobileTheme.getByRole("option", { name: "Dark" }).click();
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("dark"),
  );
  assert(
    !(await dialog.isVisible()),
    "Appearance works without opening navigation",
  );
  assert.equal(
    await mobileTheme
      .locator('[role="option"][aria-selected="true"]')
      .textContent(),
    "Dark",
    "The header reflects the selected preference",
  );
  await mobileAppearance.focus();
  await page.keyboard.press("Tab");
  assert(
    await menu.evaluate((element) => document.activeElement === element),
    "Tab moves from the theme picker to navigation",
  );
  await mobileAppearance.click();
  await mobileTheme.getByRole("option", { name: "System" }).click();
  await menu.click();
  assert(await dialog.isVisible(), "Mobile navigation must open");
  await dialog.getByRole("link", { name: "ConPaws", exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  assert(
    await dialog
      .getByRole("link", { name: "Join waitlist" })
      .evaluate((element) => document.activeElement === element),
    "Shift+Tab must remain inside mobile navigation",
  );
  await page.keyboard.press("Tab");
  assert(
    await dialog
      .getByRole("link", { name: "ConPaws", exact: true })
      .evaluate((element) => document.activeElement === element),
    "Tab wraps back to the first navigation link",
  );
  await page.keyboard.press("Escape");
  assert(!(await dialog.isVisible()), "Escape closes navigation");
  assert(
    await menu.evaluate((element) => document.activeElement === element),
    "Closing navigation restores the trigger focus",
  );

  await menu.press("Enter");
  await dialog.getByRole("link", { name: "The app", exact: true }).click();
  assert(!(await dialog.isVisible()), "A section link closes navigation");
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "inside",
    "A section link moves focus to its content",
  );

  const badge = page.locator('#waitlist input[name="name"]');
  await badge.fill("N".repeat(33));
  assert.equal(await badge.inputValue(), "N".repeat(32));
  await badge.fill("");
  // Check the rendered email constraint without enabling the closed form.
  assert(
    await page.locator('#waitlist input[type="email"]').evaluate((node) => {
      const input = node.cloneNode() as HTMLInputElement;
      input.disabled = false;
      input.value = `${"a".repeat(64)}@${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(62)}.test`;
      if (!input.checkValidity()) return false;
      input.value += "x";
      return input.validity.patternMismatch;
    }),
  );

  const waitlistClip = await page.locator("#waitlist").evaluate((element) => ({
    outlineSpace: [
      getComputedStyle(element).paddingLeft,
      getComputedStyle(element).paddingRight,
      getComputedStyle(element).paddingBottom,
    ].map((value) => Number.parseFloat(value)),
    x: getComputedStyle(element).overflowX,
    y: getComputedStyle(element).overflowY,
  }));
  assert.equal(
    waitlistClip.x,
    "clip",
    "Badge artwork stays inside the waitlist horizontally",
  );
  assert.equal(
    waitlistClip.y,
    "clip",
    "Lanyard begins at the waitlist border instead of covering the previous section",
  );
  assert(
    waitlistClip.outlineSpace.every((inset) => inset >= 4),
    "Clipping the badge must leave room for the full signup focus outline",
  );
  const gallery = page.getByRole("region", {
    name: "App preview screens",
    exact: true,
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gallery.hover();
  const theme = await page.evaluate(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  );
  const onScreenCapture = () => {
    const clip = document.querySelector("[data-phone-clip]");
    if (!(clip instanceof HTMLElement)) return [];
    const frame = clip.getBoundingClientRect();
    return [...clip.querySelectorAll("img")]
      .filter((image) => {
        if (!(image instanceof HTMLElement)) return false;
        if (getComputedStyle(image).display === "none") return false;
        const box = image.getBoundingClientRect();
        const center = box.left + box.width / 2;
        return center >= frame.left && center <= frame.right;
      })
      .map((image) => ({
        theme: image.getAttribute("data-capture-theme"),
        src: image.getAttribute("src") ?? "",
      }));
  };
  await page.waitForFunction(() => {
    const clip = document.querySelector("[data-phone-clip]");
    if (!(clip instanceof HTMLElement)) return false;
    const frame = clip.getBoundingClientRect();
    const shown = [...clip.querySelectorAll("img")].filter((image) => {
      if (!(image instanceof HTMLElement)) return false;
      if (getComputedStyle(image).display === "none") return false;
      const box = image.getBoundingClientRect();
      const center = box.left + box.width / 2;
      return center >= frame.left && center <= frame.right && box.width > 40;
    });
    return shown.length === 1;
  });
  const initialCapture = await gallery.evaluate(onScreenCapture);
  assert.equal(initialCapture.length, 1, "The preview shows one image");
  assert.equal(
    initialCapture[0]?.theme,
    theme,
    "The preview matches the active theme",
  );
  const clipped = await gallery.evaluate(() => {
    const clip = document.querySelector("[data-phone-clip]");
    if (!(clip instanceof HTMLElement)) return false;
    const frame = clip.getBoundingClientRect();
    const image = [...clip.querySelectorAll("img")].find((node) => {
      if (!(node instanceof HTMLElement)) return false;
      if (getComputedStyle(node).display === "none") return false;
      const box = node.getBoundingClientRect();
      const center = box.left + box.width / 2;
      return center >= frame.left && center <= frame.right;
    });
    if (!(image instanceof HTMLElement)) return false;
    const picture = image.getBoundingClientRect();
    const style = getComputedStyle(clip);
    return (
      style.overflowY === "hidden" &&
      picture.width > 40 &&
      picture.height > 40 &&
      picture.left >= frame.left - 1 &&
      picture.right <= frame.right + 1 &&
      picture.top >= frame.top - 1 &&
      picture.bottom <= frame.bottom + 1
    );
  });
  assert.equal(clipped, true, "The screenshot stays inside the phone bezel");
  const browse = gallery.getByRole("tab", { name: "Browse" });
  await browse.focus();
  await page.keyboard.press("ArrowRight");
  const plan = gallery.getByRole("tab", { name: "My plan" });
  assert.equal(
    await plan.getAttribute("aria-selected"),
    "true",
    "Arrow keys move the preview pills",
  );
  await page.waitForFunction(() => {
    const clip = document.querySelector("[data-phone-clip]");
    if (!(clip instanceof HTMLElement)) return false;
    const frame = clip.getBoundingClientRect();
    return [...clip.querySelectorAll("img")].some((image) => {
      if (!(image instanceof HTMLElement)) return false;
      if (getComputedStyle(image).display === "none") return false;
      const box = image.getBoundingClientRect();
      const center = box.left + box.width / 2;
      const src = image.getAttribute("src") ?? "";
      return (
        center >= frame.left &&
        center <= frame.right &&
        /plan(?:-dark)?\.png/.test(src)
      );
    });
  });
  const planned = await gallery.evaluate(onScreenCapture);
  assert.equal(planned.length, 1, "Switching screens keeps a single capture");
  assert.equal(planned[0]?.theme, theme);
  assert.match(planned[0]?.src ?? "", /plan(?:-dark)?\.png/);

  await page.setViewportSize({ width: 568, height: 320 });
  await globe.tap();
  const lastLocale = language.locator("a[data-locale]").last();
  const locale = await lastLocale.getAttribute("data-locale");
  const destination = await lastLocale.evaluate(
    (link: HTMLAnchorElement) => link.href,
  );
  await lastLocale.tap();
  await page.waitForURL(destination);
  assert.equal(
    await page.evaluate(() => localStorage.getItem("conpaws.locale")),
    locale,
  );

  await page.setViewportSize({ width: 320, height: 568 });
  // Browser font preferences enlarge rem-based padding and artwork too.
  // Text-only zoom above deliberately does not exercise that layout.
  await page.goto(new URL("/design-system", origin).href);
  await page.evaluate(() => document.fonts.ready);
  for (const size of [24, 32]) {
    await page.evaluate((px) => {
      document.documentElement.style.fontSize = `${px}px`;
    }, size);
    await page.waitForFunction(headerMeasured);
    assert.deepEqual(await measureHeaderControls(page), []);
    assert(
      await page.locator("#brand").evaluate((section) => {
        const root = document.documentElement;
        const marks = section.querySelectorAll("svg");
        return (
          root.scrollWidth <= root.clientWidth &&
          marks.length > 0 &&
          Array.from(marks).every((mark) => {
            const frame = mark.parentElement?.getBoundingClientRect();
            const rect = mark.getBoundingClientRect();
            return (
              frame &&
              rect.width > 0 &&
              rect.left >= frame.left &&
              rect.right <= frame.right &&
              Math.abs(rect.width - rect.height) < 1
            );
          })
        );
      }),
      `Brand samples stay square and fit at 320px with a ${size}px root font`,
    );
  }
  // Resizing text alone can hide the menu button. Restore keyboard focus
  // and page scrolling when the wider navigation takes its place.
  await page.setViewportSize({ width: 1024, height: 768 });
  await menu.click();
  assert(
    await dialog.isVisible(),
    "Enlarged tablet navigation uses the drawer",
  );
  await page.evaluate(() => {
    document.documentElement.style.removeProperty("font-size");
  });
  await dialog.waitFor({ state: "hidden" });
  await page.waitForFunction(
    () =>
      document.activeElement === document.querySelector("header a") &&
      document.body.style.overflow !== "hidden" &&
      document.documentElement.style.overflow !== "hidden",
  );
  assert(
    !(await menu.isVisible()),
    "Regular tablet text restores desktop navigation",
  );

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(new URL("/privacy", origin).href);
  await page.evaluate(prepareTextScale, 2);
  const table = page.locator("div[tabindex='0']:has(> table a)").first();
  await table.press("ArrowRight");
  await page.waitForFunction(
    () =>
      (document.querySelector("div[tabindex='0']:has(> table a)")?.scrollLeft ??
        0) > 0,
  );
  await page.keyboard.press("Tab");
  assert(
    await table.evaluate((wrapper) => {
      const link = document.activeElement;
      if (!(link instanceof HTMLAnchorElement) || !wrapper.contains(link))
        return false;
      const rect = link.getBoundingClientRect();
      const frame = wrapper.getBoundingClientRect();
      return (
        rect.left >= frame.left &&
        rect.right <= frame.right &&
        rect.height >= 44
      );
    }),
    "Long privacy links fit the scrollable table and are reachable from the keyboard",
  );
  await page.close();
} finally {
  await browser.close();
  // Print what was collected even when a later assertion aborts the run.
  if (failures.length) console.error(failures.join("\n"));
}

if (failures.length) process.exit(1);
console.log(
  `PASS: ${paths.length} pages at ${WIDTHS.join(", ")}px and with simulated 200% text at ${TEXT_SCALE_WIDTHS.join(" and ")}px, menus closed and open: no clipped text, labels larger than their control, sideways scroll or covered anchors; no-script, appearance, fragment, skip link, keyboard and preview controls`,
);
