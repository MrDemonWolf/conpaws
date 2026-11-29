import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Page } from "playwright-core";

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

async function signIn(page: Page, origin: URL, role: string, log: string) {
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(20_000);
  const email = `${role}@journey.example.test`;
  await page.goto(new URL("/conventions", origin).href);
  await page.waitForURL("**/sign-in?next=*");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.waitForURL("**/sign-in/code");
  await page.getByLabel("8-digit code").fill(await deliveredCode(log, email));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Display name").fill(`Fictional ${role}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/conventions");
  await page.getByLabel(`Account: Fictional ${role}, ${role}`).waitFor();
}

/** Run against a fresh migrated catalog with ADMIN_DEV_EMAIL unset. */
export async function workerJourney(origin: URL, log: string) {
  assert(["127.0.0.1", "localhost"].includes(origin.hostname));
  const browser = await chromium.launch();
  let stage = "first-owner sign-in";
  try {
    const owner = await browser.newPage();
    await signIn(owner, origin, "owner", log);

    stage = "owner invite";
    await owner.goto(new URL("/team", origin).href);
    await owner.getByLabel("Email address").fill("editor@journey.example.test");
    await owner.getByRole("button", { name: "Send invite" }).click();
    await owner.waitForURL(/\/team\?saved=invite(?:-unsent)?$/);
    await owner.reload();
    await owner.getByRole("button", { name: "Withdraw" }).waitFor();

    stage = "invited editor sign-in";
    const editor = await browser.newPage();
    await signIn(editor, origin, "editor", log);

    stage = "private catalog draft";
    await editor.goto(new URL("/conventions/new", origin).href);
    const name = "Fictional Journey Convention";
    await editor.getByLabel("Convention name").fill(name);
    await editor.getByLabel("Public URL key").fill("fictional-journey");
    await editor.getByLabel("Start date").fill("2031-07-18");
    await editor.getByLabel("End date").fill("2031-07-19");
    await editor.getByLabel("City", { exact: true }).fill("Example City");
    await editor.getByLabel("Country").fill("United States");
    await editor
      .getByLabel("Official organizer website")
      .fill("https://example.test/journey");
    await editor.getByRole("button", { name: "Save as private draft" }).click();
    await editor.waitForURL(/\/conventions\/[0-9a-f-]{36}$/);
    await editor.reload();
    await editor.getByRole("heading", { name, exact: true }).waitFor();

    await editor.locator('[data-status="draft"]').first().waitFor();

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
    console.log(
      "PASS: local Worker owner setup, invite acceptance, editor permissions, draft persistence and sign-out",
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
