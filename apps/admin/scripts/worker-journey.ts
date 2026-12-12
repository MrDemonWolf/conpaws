import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Page } from "playwright-core";
import { journey } from "../../../scripts/catalog-journey";
import { prepareTextScale } from "../../../scripts/layout";

async function deliveredCode(log: string, address: string) {
  const prefix = `[local only] ConPaws Admin code for ${address}: `;
  for (let attempt = 0; attempt < 50; attempt++) {
    const content = await readFile(log, "utf8");
    const start = content.lastIndexOf(prefix);
    if (start !== -1) {
      const code = /^\d{4}-\d{4}/.exec(content.slice(start + prefix.length));
      if (code) return code[0];
    }
    await delay(100);
  }
  throw new Error("Local mailbox timeout");
}

const address = (alias: string) => `${alias}@journey.example.test`;

async function signIn(
  page: Page,
  origin: URL,
  alias: string,
  log: string,
  badge = alias,
) {
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(20_000);
  const email = address(alias);
  await page.goto(new URL("/conventions", origin).href);
  await page.waitForURL("**/sign-in?next=*");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForURL("**/sign-in/code");
  await page.getByLabel("8-digit code").fill(await deliveredCode(log, email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Display name").fill(`Fictional ${alias}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/conventions");
  await page.getByLabel(`Account: Fictional ${alias}, ${badge}`).waitFor();
}

async function invite(
  page: Page,
  alias: string,
  orgRole?: "org_owner" | "org_editor",
) {
  const send = page.getByRole("button", { name: "Send invite" });
  const form = page.locator("form").filter({ has: send });
  await form.getByLabel("Email address").fill(address(alias));
  if (orgRole) await form.getByLabel("Org role").selectOption(orgRole);
  await send.click();
  await page.waitForURL(/\?saved=invite(?:-unsent)?$/);
}

async function publish(page: Page, revision: number) {
  await page
    .getByLabel("Change summary")
    .fill(`Fictional revision ${revision}`);
  await page
    .getByRole("button", { name: `Publish revision ${revision}` })
    .click();
  await page.waitForURL(`**?published=${revision}`);
  await page.reload();
  await page
    .getByText(`Revision v${revision} is the current published revision.`)
    .waitFor();
  await page.getByText(`Live v${revision}`, { exact: true }).waitFor();
  assert.equal(
    await page.getByText("Unpublished edits", { exact: true }).count(),
    0,
  );
}

// The entire status label and count must remain visible when the chips wrap.
function statusOptionsFit(group: Element) {
  const options = Array.from(group.querySelectorAll("button[aria-pressed]"));
  return (
    options.length === 4 &&
    group.querySelectorAll('[aria-pressed="true"]').length === 1 &&
    options.every((option) => {
      const rect = option.getBoundingClientRect();
      return (
        rect.width >= 44 &&
        rect.height >= 44 &&
        option.scrollWidth <= option.clientWidth + 1 &&
        option.scrollHeight <= option.clientHeight + 1
      );
    })
  );
}

function measureMobileLayout(nav: Element) {
  const root = document.documentElement;
  const links = Array.from(nav.querySelectorAll("a"));
  const boxes = links.map((link) => link.getBoundingClientRect());
  return {
    scrolls: root.scrollWidth > root.clientWidth,
    navigationFits:
      links.length === 5 &&
      links.every((link) => link.scrollWidth <= link.clientWidth + 1) &&
      boxes.every(
        (box, index) =>
          box.width >= 44 &&
          box.height >= 44 &&
          box.left >= 0 &&
          box.right <= root.clientWidth &&
          box.top >= 0 &&
          box.bottom <= root.clientHeight &&
          boxes
            .slice(index + 1)
            .every(
              (other) =>
                box.right <= other.left ||
                other.right <= box.left ||
                box.bottom <= other.top ||
                other.bottom <= box.top,
            ),
      ),
  };
}

function sessionControlsFit(form: Element) {
  const viewport = document.documentElement.clientWidth;
  const times = form.querySelectorAll('input[type="date"], input[type="time"]');
  const controls = form.querySelectorAll(
    "input:not([type=hidden]), textarea, select, button",
  );
  return (
    document.documentElement.scrollWidth <= viewport &&
    times.length === 4 &&
    Array.from(times).every(
      (field) => field.scrollWidth <= field.clientWidth + 1,
    ) &&
    Array.from(controls).every((field) => {
      const box = field.getBoundingClientRect();
      return box.height >= 44 && box.left >= 0 && box.right <= viewport;
    })
  );
}

type SessionText = { title: string; room: string; description: string };

async function editSessionText(
  page: Page,
  convention: URL,
  current: SessionText,
  next: SessionText,
) {
  // A full navigation checks persistence and gives each save its own URL change.
  await page.goto(convention.href);
  await page.evaluate(setRootFontSize, 32);
  await page
    .locator("#schedule summary")
    .filter({ hasText: current.title })
    .tap();
  const form = page.getByRole("form", {
    name: `Edit ${current.title}`,
    exact: true,
  });
  for (const [key, label] of [
    ["title", "Session title"],
    ["room", "Room"],
  ] as const) {
    const field = form.getByLabel(label);
    assert.equal(await field.inputValue(), current[key]);
    await field.fill(next[key]);
    assert(
      await field.evaluate(
        (control) =>
          control.scrollWidth <= control.clientWidth + 1 &&
          control.scrollHeight <= control.clientHeight + 1,
      ),
    );
  }
  const description = form.getByLabel("Description");
  assert.equal(await description.inputValue(), current.description);
  await description.fill(next.description);
  assert.equal(await description.inputValue(), next.description);
  assert(await form.evaluate(sessionControlsFit));
  await form.getByRole("button", { name: "Save session" }).tap();
  await page.waitForURL("**?saved=session");
}

async function setRootFontSize(px: number) {
  document.documentElement.style.fontSize = `${px}px`;
  window.scrollTo(0, 0);
  await document.fonts.ready;
}

function targetIsReachable(control: Element) {
  const panel = control.closest(".admin-header-panel");
  // Scroll long menus, but leave keyboard focus where Tab actually landed.
  if (panel) control.scrollIntoView({ block: "center", behavior: "instant" });
  const box = control.getBoundingClientRect();
  return (
    box.width >= 44 &&
    box.height >= 44 &&
    (!panel || panel.clientHeight >= box.height) &&
    control.contains(
      document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      ),
    )
  );
}

/** Run against a fresh migrated catalog with ADMIN_DEV_EMAIL unset. */
export async function workerJourney(origin: URL, log: string) {
  assert(["127.0.0.1", "localhost"].includes(origin.hostname));
  const browser = await chromium.launch();
  let stage = "first-owner sign-in";
  try {
    const owner = await browser.newPage({ hasTouch: true });
    await signIn(owner, origin, "owner", log);

    stage = "owner invite";
    await owner.goto(new URL("/team", origin).href);
    await invite(owner, "editor");
    await owner.reload();
    await owner.getByRole("button", { name: "Withdraw" }).waitFor();

    stage = "invited editor sign-in";
    const editor = await browser.newPage();
    await signIn(editor, origin, "editor", log);

    stage = "private catalog draft";
    await editor.goto(new URL("/conventions/new", origin).href);
    const name = "Fictional Journey Convention";
    await editor.getByLabel("Convention name").fill(name);
    await editor.getByLabel("Public URL key").fill(journey.slug);
    await editor.getByLabel("Start date").fill("2031-07-18");
    await editor.getByLabel("End date").fill("2031-07-19");
    await editor.getByLabel("City", { exact: true }).fill("Example City");
    await editor.getByLabel("Country").fill("United States");
    await editor
      .getByLabel("Official organizer website")
      .fill("https://example.test/journey");
    await editor.getByLabel("Organizer source checked").fill("2026-01-01");
    stage = "large text in convention setup";
    const desktop = editor.viewportSize();
    assert(desktop);
    await editor.setViewportSize({ width: 320, height: 680 });
    await editor.evaluate(setRootFontSize, 32);
    assert(
      await editor
        .locator('input[type="date"], input[name="timezone"]')
        .evaluateAll(
          (fields) =>
            fields.length === 4 &&
            fields.every((field) => field.scrollWidth <= field.clientWidth + 1),
        ),
    );
    await editor.setViewportSize(desktop);
    await editor.evaluate(setRootFontSize, 16);
    stage = "save private catalog draft";
    await editor.getByRole("button", { name: "Save as private draft" }).click();
    await editor.waitForURL(/\/conventions\/[0-9a-f-]{36}$/);
    await editor.reload();
    await editor.getByRole("heading", { name, exact: true }).waitFor();

    await editor.locator('[data-status="draft"]').first().waitFor();
    const convention = new URL(editor.url());
    stage = "first staff publication";
    await publish(editor, 1);

    stage = "editor team permissions";
    await editor.goto(new URL("/team", origin).href);
    await editor
      .getByRole("heading", { name: "Owner permissions required" })
      .waitFor();
    assert.equal(
      await editor.getByRole("button", { name: "Send invite" }).count(),
      0,
    );

    stage = "editor sign-out";
    await editor.getByLabel("Account: Fictional editor, editor").click();
    await editor.getByRole("button", { name: "Sign out", exact: true }).click();
    await editor.waitForURL("**/sign-in?signed-out=1");
    await editor.goto(new URL("/conventions", origin).href);
    await editor.waitForURL("**/sign-in?next=*");

    stage = "owner confirms membership";
    await owner.reload();
    await owner.getByText("Fictional editor", { exact: true }).waitFor();
    assert.equal(
      await owner.getByRole("button", { name: "Withdraw" }).count(),
      0,
    );
    stage = "organization hand-over";
    const org = "Fictional Journey Guild";
    await owner.goto(new URL("/organizations", origin).href);
    await owner.getByLabel("Organization name").fill(org);
    await owner.getByRole("button", { name: "Create organization" }).click();
    await owner.waitForURL("**?saved=created");
    await owner
      .getByLabel("Convention", { exact: true })
      .selectOption(convention.pathname.slice("/conventions/".length));
    await owner.getByRole("button", { name: "Hand over", exact: true }).click();
    await owner.waitForURL("**?saved=attached");
    await invite(owner, "lead", "org_owner");

    stage = "organization owner access";
    const lead = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await signIn(lead, origin, "lead", log, `Org owner · ${org}`);
    assert.equal(
      await lead.getByText("ConPaws Preview Con", { exact: false }).count(),
      0,
    );
    assert.equal(
      await lead
        .locator('a[href="/conventions/new"], a[href="/organizations"]')
        .count(),
      0,
    );
    stage = "organization counts exclude other teams";
    await lead
      .getByRole("button", { name: /^all 1$/i, pressed: true })
      .waitFor();
    await lead.getByRole("button", { name: /^draft 0$/i }).waitFor();
    await lead
      .getByRole("link", { name: new RegExp(name) })
      .first()
      .click();
    await lead.waitForURL(convention.href);
    await lead
      .getByText(
        /Provided by ConPaws staff.*until the next publish.*Listed by the convention/,
      )
      .waitFor();

    stage = "organization team invite";
    const team = new URL("/team", origin).href;
    await lead.goto(team);
    await invite(lead, "partner", "org_editor");
    const partner = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await signIn(partner, origin, "partner", log, `Org editor · ${org}`);
    await partner.goto(team);
    await partner
      .getByRole("listitem")
      .filter({ hasText: "Fictional lead" })
      .waitFor();
    assert.equal(
      await partner.getByRole("button", { name: "Send invite" }).count(),
      0,
    );

    stage = "organizer adds an overnight session";
    await partner.goto(convention.href);
    const session = partner.getByRole("form", { name: "Add a session" });
    await session.getByLabel("Session title").fill(journey.session.title);
    await session.getByLabel("Room").fill(journey.session.room);
    for (const [label, value] of [
      ["Start", journey.session.startsAt],
      ["End", journey.session.endsAt],
    ] as const) {
      await session.getByLabel(`${label} date`).fill(value.slice(0, 10));
      await session.getByLabel(`${label} time`).fill(value.slice(11));
    }
    stage = "keep the session draft when a time or date is reversed";
    const startDate = session.getByLabel("Start date");
    const endDate = session.getByLabel("End date");
    await endDate.fill(journey.session.startsAt.slice(0, 10));
    assert.equal(
      await session.locator("input:invalid").getAttribute("name"),
      "endsAtTime",
    );
    await startDate.fill(journey.session.endsAt.slice(0, 10));
    await session.getByRole("button", { name: "Add session" }).tap();
    await session.locator('input[name="endsAtDate"]:invalid:focus').waitFor();
    assert.equal(
      await session.getByLabel("Session title").inputValue(),
      journey.session.title,
    );
    assert.equal(
      await session.getByLabel("Room").inputValue(),
      journey.session.room,
    );
    await startDate.fill(journey.session.startsAt.slice(0, 10));
    await endDate.fill(journey.session.endsAt.slice(0, 10));
    assert.equal(await session.locator("input:invalid").count(), 0);

    stage = "mobile session controls";
    for (const [width, size] of [
      [320, 32],
      [390, 16],
    ] as const) {
      await partner.setViewportSize({ width, height: 844 });
      await partner.evaluate(setRootFontSize, size);
      assert(await session.evaluate(sessionControlsFit));
    }
    await session.getByRole("button", { name: "Add session" }).tap();
    await partner.waitForURL("**?saved=session");
    await partner.getByText("Live v1", { exact: true }).waitFor();
    await partner.getByText("Unpublished edits", { exact: true }).waitFor();
    await partner.getByText(/Attendees still see v1\./).waitFor();
    await partner
      .locator("#schedule summary")
      .filter({ hasText: journey.session.title })
      .filter({ hasText: "Jul 18, 2031 23:30 – Jul 19, 2031 00:15" })
      .waitFor();

    stage = "large text in the session editor";
    const original = { ...journey.session, description: "" };
    const atLimit = {
      title: `${"Lantern ".repeat(17)}Hall`,
      room: `${"Willow ".repeat(14)}AB`,
      description: `${`${"D".repeat(99)}\n`.repeat(9)}${"E".repeat(100)}`,
    };
    await partner.setViewportSize({ width: 320, height: 680 });
    await editSessionText(partner, convention, original, atLimit);
    stage =
      "reject oversized session fields without changing the saved session";
    for (const [field, limit] of [
      ["title", 140],
      ["room", 100],
      ["description", 1000],
    ] as const) {
      await partner.goto(convention.href);
      await partner
        .locator("#schedule summary")
        .filter({ hasText: atLimit.title })
        .tap();
      const form = partner.getByRole("form", {
        name: `Edit ${atLimit.title}`,
        exact: true,
      });
      const input = form.locator(`[name="${field}"]`);
      const excess = "X".repeat(limit + 1);
      await input.fill(excess);
      assert.equal(await input.inputValue(), excess.slice(0, limit));
      // Bypass only the browser constraint to exercise the authenticated action.
      await input.evaluate((node) => node.removeAttribute("maxlength"));
      await input.fill(excess);
      assert.equal(await input.inputValue(), excess);
      await form.getByRole("button", { name: "Save session" }).tap();
      await partner.waitForURL(
        (url) =>
          url.searchParams.get("error") === "invalid-event" &&
          url.searchParams.get("field") === field,
      );
    }
    stage = "persist and restore the original session text";
    await editSessionText(partner, convention, atLimit, original);
    await partner.reload();
    await partner
      .locator("#schedule summary")
      .filter({ hasText: journey.session.title })
      .filter({ hasText: journey.session.room })
      .tap();
    assert.equal(
      await partner
        .getByRole("form", { name: `Edit ${original.title}`, exact: true })
        .getByLabel("Description")
        .inputValue(),
      original.description,
    );

    await partner.setViewportSize({ width: 390, height: 844 });
    stage = "organization publication";
    await partner.locator("#setup-details summary").tap();
    await partner.getByLabel("Program schedule").selectOption("partial");
    await partner.getByRole("button", { name: "Save details" }).tap();
    await partner.waitForURL("**?saved=details");
    await publish(partner, 2);
    await partner
      .getByText(/Public label: “Listed by the convention”/)
      .waitFor();

    stage = "organization removal and loss of access";
    await lead.goto(team);
    await lead
      .getByRole("button", { name: `Remove ${address("partner")}` })
      .click();
    await lead.waitForURL("**?saved=removed");
    await partner.reload();
    await partner.waitForURL("**/sign-in?next=*");

    stage = "mobile catalog controls";
    await owner.setViewportSize({ width: 390, height: 844 });
    await owner.goto(new URL("/conventions", origin).href);
    const statusFilter = owner.getByRole("group", {
      name: "Convention status",
    });
    const search = owner.getByRole("searchbox");
    const filter = owner.getByRole("button", { name: "Filter conventions" });
    const sort = owner.getByRole("link", { name: /^Start date/ });
    await owner
      .getByRole("link", { name: "Add convention", exact: true })
      .waitFor();
    await statusFilter
      .getByRole("button", { name: /^all 2$/i, pressed: true })
      .waitFor();
    stage = "start date order";
    const results = owner.locator("main ul a");
    const lastResult = await results.last().getAttribute("href");
    await sort.click();
    await owner.waitForURL((url) => url.searchParams.get("order") === "desc");
    assert.equal(await results.first().getAttribute("href"), lastResult);

    stage = "search with status and sort preserved";
    await search.fill("Journey");
    await statusFilter.getByRole("button", { name: /^draft 1$/i }).click();
    await owner
      .getByRole("heading", { name: "No matching conventions" })
      .waitFor();
    await statusFilter
      .getByRole("button", { name: /^draft 0$/i, pressed: true })
      .waitFor();
    assert.equal(new URL(owner.url()).searchParams.get("order"), "desc");
    await statusFilter.getByRole("button", { name: /^published 1$/i }).click();
    await statusFilter
      .getByRole("button", { name: /^published 1$/i, pressed: true })
      .waitFor();
    assert.equal(await search.inputValue(), "Journey");
    assert.equal(await results.getAttribute("href"), convention.pathname);
    await search.fill("Preview");
    await filter.click();
    await owner
      .getByRole("heading", { name: "No matching conventions" })
      .waitFor();
    await owner.getByRole("link", { name: "Clear filters" }).click();
    await owner.waitForURL(new URL("/conventions", origin).href);
    assert.equal(await search.inputValue(), "");

    stage = "mobile layout";
    await owner.setViewportSize({ width: 320, height: 800 });
    const brand = owner.getByRole("link", { name: "ConPaws Admin workspace" });
    assert.equal((await brand.textContent())?.trim(), "ConPaws Admin");
    const nav = owner.getByRole("navigation", { name: "Main navigation" });
    for (const path of [
      "/conventions",
      "/conventions/new",
      "/overview",
      "/organizations",
      "/team",
      "/activity",
      "/account",
    ]) {
      stage = `mobile navigation to ${path}`;
      assert((await owner.goto(new URL(path, origin).href))?.ok());
      assert.equal(new URL(owner.url()).pathname, path);
      for (const scale of [1, 2]) {
        const label = `${path} at 320px with ${scale * 100}% text`;
        stage = `mobile layout on ${label}`;
        await owner.evaluate(prepareTextScale, scale);
        const { scrolls, navigationFits } =
          await nav.evaluate(measureMobileLayout);
        stage = `document width on ${label}`;
        assert(!scrolls);
        stage = `navigation targets on ${label}`;
        assert(navigationFits);
        if (path === "/conventions") {
          stage = `status filter on ${label}`;
          assert(await statusFilter.evaluate(statusOptionsFit));
          stage = `keyboard focus on the first result on ${label}`;
          await sort.press("Tab");
          assert(
            await owner.locator("main ul a:focus-visible").evaluate((link) => {
              // An outside outline disappears when the card clips the row.
              const style = getComputedStyle(link);
              const width = Number.parseFloat(style.outlineWidth);
              return (
                width > 0 && Number.parseFloat(style.outlineOffset) <= -width
              );
            }),
          );
        }
      }
    }
    // A heading can break mid-word without causing horizontal scroll.
    for (const path of ["/conventions", "/organizations"]) {
      await owner.goto(new URL(path, origin).href);
      for (const width of [320, 390, 640]) {
        stage = `page heading on ${path} at ${width}px with a 32px root font`;
        await owner.setViewportSize({ width, height: 800 });
        await owner.evaluate(setRootFontSize, 32);
        assert(
          await owner.locator("main h1").evaluate((heading) => {
            const line = Number.parseFloat(
              getComputedStyle(heading).lineHeight,
            );
            return (
              heading.scrollHeight <= line + 1 &&
              heading.scrollWidth <= heading.clientWidth + 1
            );
          }),
        );
        if (path === "/conventions") {
          stage = `status labels at ${width}px with a 32px root font`;
          assert(await statusFilter.evaluate(statusOptionsFit));
        }
      }
    }
    stage = "landscape header panels";
    await owner.setViewportSize({ width: 568, height: 320 });
    await owner.goto(new URL("/conventions", origin).href);
    const install = owner.getByRole("button", { name: "Install", exact: true });
    const help = owner.getByRole("button", {
      name: "Close install instructions",
    });
    const account = owner.locator('summary[aria-label^="Account:"]');
    const signOut = owner.getByRole("button", {
      name: "Sign out",
      exact: true,
    });
    await install.tap();
    await help.waitFor();
    await owner.keyboard.press("Escape");
    await help.waitFor({ state: "hidden" });
    assert(
      await install.evaluate((button) => button === document.activeElement),
    );
    await install.tap();
    await help.waitFor();
    await account.tap();
    await help.waitFor({ state: "hidden" });
    await signOut.waitFor();
    await owner.keyboard.press("Escape");
    await signOut.waitFor({ state: "hidden" });
    assert(
      await account.evaluate((button) => button === document.activeElement),
    );

    // Root font preferences also scale rem-based panel and navigation space.
    const signOutEverywhere = owner.getByRole("button", {
      name: "Sign out on all devices",
      exact: true,
    });
    await owner.evaluate(setRootFontSize, 24);
    for (const height of [320, 326, 512]) {
      await owner.setViewportSize({ width: 568, height });
      for (const [trigger, control, label] of [
        [install, help, "Install"],
        [account, signOutEverywhere, "Account"],
      ] as const) {
        stage = `${label} panel at 568×${height} with a 24px root font`;
        await trigger.tap();
        assert(await control.evaluate(targetIsReachable));
        await owner.keyboard.press("Escape");
        await control.waitFor({ state: "hidden" });
      }
    }

    const workspace = owner.getByRole("link", {
      name: "ConPaws Admin workspace",
    });
    for (const [width, height] of [
      [320, 568],
      [568, 320],
    ] as const) {
      stage = `header and navigation at ${width}×${height} with a 32px root font`;
      await owner.setViewportSize({ width, height });
      await owner.evaluate(setRootFontSize, 32);
      const layout = await nav.evaluate(measureMobileLayout);
      assert(!layout.scrolls && layout.navigationFits);
      assert(
        await workspace.evaluate((link) => {
          const bounds = link.getBoundingClientRect();
          return (
            bounds.height <= 64 && link.scrollWidth <= link.clientWidth + 1
          );
        }),
      );
      for (const control of [workspace, install, account]) {
        assert(await control.evaluate(targetIsReachable));
      }
      stage = `focused filters at ${width}×${height} with a 32px root font`;
      await search.focus();
      for (const control of [
        filter,
        ...(await statusFilter.getByRole("button").all()),
        sort,
      ]) {
        await owner.keyboard.press("Tab");
        assert(
          await control.evaluate((target) => target === document.activeElement),
        );
        assert(await control.evaluate(targetIsReachable));
      }
    }
    stage = "convention disclosures at 320×568 with a 32px root font";
    await owner.setViewportSize({ width: 320, height: 568 });
    await owner.getByRole("link", { name: /ConPaws Preview Con/ }).click();
    await owner.locator("#schedule summary").first().waitFor();
    await owner.evaluate(setRootFontSize, 32);
    assert(
      await owner
        .locator("#setup-details summary, #schedule summary")
        .evaluateAll((rows) =>
          rows.every((row) => row.scrollWidth <= row.clientWidth + 1),
        ),
    );
    console.log(
      "PASS: local admin navigation, landscape header controls and large-text convention disclosures",
    );
    console.log(
      "PASS: local owner setup, invites, scoped access, draft, hand-over, publication, removal and sign-out",
    );
    return (await owner.context().cookies(origin.href))
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
  } catch {
    // Playwright errors can include filled values and HTML. Keep private data out of CI.
    throw new Error(`Admin Worker journey failed during ${stage}`);
  } finally {
    await browser.close();
  }
}
