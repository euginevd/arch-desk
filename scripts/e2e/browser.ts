/**
 * The same review as e2e/drive.ts, clicked through the web app in a real browser, as a
 * named architect and then a project team (Playwright's Chromium), against the web app built and served by `vite preview`.
 * e2e/local.ts --browser runs it after setting up the endpoint and repository.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";

// Required, not imported, so a Playwright installed globally (NODE_PATH) is found too.
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

export async function clickThrough(web: string, log = (l: string) => console.log(l)) {
  const checks: { ok: boolean; what: string }[] = [];
  const check = (ok: boolean, what: string) => {
    checks.push({ ok, what });
    log(`${ok ? "ok  " : "FAIL"} ${what}`);
  };
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1680, height: 1262 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  // Through the API, so it works on a build made without the demo's sign-in page.
  const signIn = async (p: Page, account: string) => {
    const res = await p.request.post(`${web}/api/work/test-sign-in`, {
      data: { account },
      headers: { origin: web },
    });
    if (!res.ok()) throw new Error(`sign in as ${account}: ${String(res.status())}`);
    await p.goto(web);
    await p.getByRole("navigation", { name: "Main" }).waitFor();
  };
  const tab = (name: string) => page.getByRole("tab", { name }).click();
  const menuIs = async (p: Page, items: string) => {
    const links = p.getByRole("navigation", { name: "Main" }).getByRole("link");
    return (await links.allInnerTexts()).map((each) => each.trim()).join() === items;
  };
  const long = { timeout: 60_000 };

  try {
    await signIn(page, "named-architect");
    check(await menuIs(page, "Today,Designs"), "an architect's menu is their own");
    // Go-live testing is off the menu until the Assurance Team is built. Its address still works.
    await page.goto(`${web}/#/testing`);
    await page.getByRole("button", { name: "Start review" }).click();
    await page.waitForURL(/#\/testing\/reviews\/[0-9a-f-]{36}$/, long);
    const id = page.url().split("/").at(-1) ?? "";
    log(`review ${id}`);

    // Assess: the plan waits for the architect.
    await tab("Threat model");
    const accept = page.getByRole("button", {
      name: /^Accept (the plan|the rest) and run the tests$/,
    });
    await accept.click(long);
    check(true, "accepts the plan from the threat model");

    // Test, then triage: confirm the cross-member leak.
    await tab("Findings");
    const confirm = page.getByRole("button", { name: "Confirm f1" });
    await confirm.waitFor(long);
    await confirm.click();
    await page.getByRole("textbox", { name: "Owner" }).fill("Platform team");
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    check(true, "confirms f1 with an owner");

    // Fix and prevent: draft, then approve the fix and the guardrail.
    await tab("Fixes");
    await page.getByRole("button", { name: /^Draft fixes for 1 finding$/ }).click();
    for (const p of ["p1", "p2"]) {
      const approve = page.getByRole("button", { name: `Approve ${p}` });
      await approve.click(long);
      await approve.waitFor({ state: "detached", ...long });
    }
    check(true, "approves the fix and the guardrail");

    // Retest.
    await tab("Findings");
    await page.getByRole("button", { name: /^Retest \d+ findings?$/ }).click(long);
    const row = page.getByRole("row").filter({ hasText: "Ask for another policy's claims" });
    await row.getByText("Fixed on retest").waitFor(long);
    check(true, "the leak shows fixed on retest");

    // Map controls.
    await tab("Controls");
    await page.getByRole("button", { name: "Map controls" }).click();
    const ism = page.getByRole("row").filter({ hasText: "ISM-2157" });
    await ism.waitFor(long);
    check(/Met/.test(await ism.innerText()), "ISM-2157 is met");

    // Sign off.
    await tab("Decision");
    await page.getByRole("radio", { name: /Go with conditions/ }).check();
    await page
      .getByRole("textbox", { name: "Why" })
      .fill("The cross-policy leak is fixed and held on retest, with a guardrail behind it.");
    await page.getByRole("textbox", { name: "Condition 1" }).fill("Triage the open findings.");
    await page.getByRole("textbox", { name: "Owner" }).fill("Platform team");
    const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel("Due").fill(due);
    await page.getByRole("button", { name: "Sign off: Go with conditions" }).click();
    const pack = page.getByRole("link", { name: "Download the evidence pack" });
    await pack.waitFor(long);
    const recorded = (await page.locator(".signoff-hash code").innerText()).trim();
    const [download] = await Promise.all([page.waitForEvent("download"), pack.click()]);
    const bytes = await readFile(await download.path());
    const hash = createHash("sha256").update(bytes).digest("hex");
    check(hash === recorded, "the pack download matches the hash on the page");

    // A project team has its own portal, with no page for go-live testing yet. It may still
    // download the same pack.
    const team = await (await browser.newContext()).newPage();
    await signIn(team, "project-team");
    check(await menuIs(team, "Home,Messages,Designs"), "a project team's menu is its own");
    await team.goto(`${web}/#/testing/reviews/${id}`);
    await team.getByRole("heading", { name: "There's no page here" }).waitFor();
    const theirs = await team.request.get(`${web}/api/work/testing/reviews/${id}/pack`);
    const same = createHash("sha256")
      .update(await theirs.body())
      .digest("hex");
    check(theirs.ok() && same === recorded, "the project team downloads the same pack");

    // An administrator runs the workspace, and sees no designs or tests.
    const admin = await (await browser.newContext()).newPage();
    await signIn(admin, "administrator");
    check(
      await menuIs(admin, "Overview,Agents,Standards,Security,Audit"),
      "an administrator's menu is their own",
    );
    await admin.getByRole("link", { name: "Settings", exact: true }).click();
    await admin.getByRole("textbox", { name: "Company name" }).fill("Harbour Health");
    await admin.getByRole("button", { name: "Save" }).first().click();
    await admin.locator(".who-detail", { hasText: "Harbour Health" }).waitFor();
    check(true, "a new company name shows at the top right");
    await admin
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Audit" })
      .click();
    await admin
      .getByText(/Harbour Health/)
      .nth(1)
      .waitFor();
    check(true, "and the change is in the audit log");
  } catch (caught) {
    check(false, (caught as Error).message.split("\n")[0] ?? "failed");
    const shot = join(tmpdir(), "arch-desk-e2e-failure.png");
    await page.screenshot({ path: shot }).catch(() => undefined);
    log(`     screenshot: ${shot}`);
  } finally {
    await browser.close();
  }
  return checks.filter((c) => !c.ok).length;
}
