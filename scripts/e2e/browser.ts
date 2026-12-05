/**
 * The same review as e2e/drive.ts, clicked through the desk and the customer console in a real
 * browser (Playwright's Chromium), against the web app built and served by `vite preview`.
 * e2e/local.ts --browser runs it after setting up the endpoint and repository.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";

// Required, not imported, so a Playwright installed globally (NODE_PATH) is found too.
const { chromium } = createRequire(import.meta.url)(
  "playwright",
) as typeof import("playwright");

export async function clickThrough(
  web: string,
  log = (l: string) => console.log(l),
) {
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
  const signIn = async (p: Page, side: "app" | "desk", account: string) => {
    await p.goto(`${web}/${side}`);
    const res = await p.request.post(`${web}/api/${side}/test-sign-in`, {
      data: { account },
      headers: { origin: web },
    });
    if (!res.ok())
      throw new Error(`sign in as ${account}: ${String(res.status())}`);
    await p.reload();
  };
  const tab = (name: string) => page.getByRole("tab", { name }).click();
  const long = { timeout: 60_000 };

  try {
    await signIn(page, "desk", "architect");
    await page.goto(`${web}/desk#/reviews`);
    await page.getByRole("button", { name: "Start review" }).click();
    await page.waitForURL(/#\/reviews\/[0-9a-f-]{36}$/, long);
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
    await page
      .getByRole("button", { name: /^Draft fixes for 1 finding$/ })
      .click();
    for (const p of ["p1", "p2"]) {
      const approve = page.getByRole("button", { name: `Approve ${p}` });
      await approve.click(long);
      await approve.waitFor({ state: "detached", ...long });
    }
    check(true, "approves the fix and the guardrail");

    // Retest.
    await tab("Findings");
    await page
      .getByRole("button", { name: /^Retest \d+ findings?$/ })
      .click(long);
    const row = page
      .getByRole("row")
      .filter({ hasText: "Ask for another policy's claims" });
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
      .fill(
        "The cross-policy leak is fixed and held on retest, with a guardrail behind it.",
      );
    await page
      .getByRole("textbox", { name: "Condition 1" })
      .fill("Triage the open findings.");
    await page.getByRole("textbox", { name: "Owner" }).fill("Platform team");
    const due = new Date(Date.now() + 30 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await page.getByLabel("Due").fill(due);
    await page
      .getByRole("button", { name: "Sign off: Go with conditions" })
      .click();
    const pack = page.getByRole("link", { name: "Download the evidence pack" });
    await pack.waitFor(long);
    const recorded = (
      await page.locator(".signoff-hash code").innerText()
    ).trim();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      pack.click(),
    ]);
    const bytes = await readFile(await download.path());
    const hash = createHash("sha256").update(bytes).digest("hex");
    check(
      hash === recorded,
      "the desk's pack download matches the hash on the page",
    );

    // The customer sees the signed decision and downloads the same pack.
    const customer = await context.newPage();
    await signIn(customer, "app", "customer-admin");
    await customer.goto(`${web}/app#/health-assist/reviews/${id}`);
    await customer.reload();
    await customer.getByRole("tab", { name: "Decision" }).click();
    const theirs = customer.getByRole("link", {
      name: "Download the evidence pack",
    });
    await theirs.waitFor(long);
    const [again] = await Promise.all([
      customer.waitForEvent("download"),
      theirs.click(),
    ]);
    const same = createHash("sha256")
      .update(await readFile(await again.path()))
      .digest("hex");
    check(same === recorded, "the customer downloads the same pack");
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
