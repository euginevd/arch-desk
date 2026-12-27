/**
 * One go-live review, as e2e/drive.ts does it, clicked through the web app in a real browser
 * (Playwright's Chromium): a project team in the Requester portal and a reviewer in theirs,
 * side by side. It runs against the web app built and served by `vite preview`. e2e/local.ts
 * --browser starts everything it needs.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright";

// Required, not imported, so a Playwright installed globally (NODE_PATH) is found too.
const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

export async function clickThrough(
  web: string,
  system: { endpoint: string; token: string; repo: { repo: string; ref: string } },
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
  const menuIs = async (p: Page, items: string) => {
    const links = p.getByRole("navigation", { name: "Main" }).getByRole("link");
    // The first line of each. An item can have a count of what's unread after its name.
    const shown = (await links.allInnerTexts()).map((each) => each.trim().split("\n")[0]).join();
    if (shown !== items) console.log(`The menu has ${shown}, not ${items}`);
    return shown === items;
  };
  const long = { timeout: 60_000 };

  try {
    await signIn(page, "named-architect");
    check(
      await menuIs(page, "Home,Requests,Reviews,Decisions,Security risks,AI testing,Systems"),
      "a reviewer's menu is their own",
    );
    const sam = await (
      await browser.newContext({ viewport: { width: 1440, height: 900 } })
    ).newPage();
    await signIn(sam, "project-team");
    check(await menuIs(sam, "Home,Designs,Requests"), "a project team's menu is their own");

    // The project team connects what it built, starting from the signed design's own page.
    await sam.getByRole("link", { name: /^Designs/ }).click();
    await sam.getByRole("main").getByText("Lending policy search").first().click();
    await sam.getByRole("link", { name: "See its AI testing" }).click();
    await sam.getByRole("button", { name: "Connect it" }).click();
    const dialog = sam.getByRole("dialog", { name: "Connect the system" });
    await dialog.getByRole("textbox", { name: "Its address" }).fill(system.endpoint);
    await dialog.getByLabel("What kind of system").selectOption({ label: "Claims assistant" });
    await dialog.getByLabel("A test person's token").fill(system.token);
    await dialog.getByRole("textbox", { name: "GitHub repository" }).fill(system.repo.repo);
    await dialog.getByRole("button", { name: "Connect", exact: true }).click();
    await sam.getByRole("heading", { name: "Approve the test address." }).waitFor(long);
    check(
      !(await sam.getByRole("button", { name: "Approve it" }).isVisible()),
      "the project team connects its system, and can't approve the address itself",
    );

    // The reviewer finds it in Go-live, approves the address and starts.
    const main = page.getByRole("main");
    await page.getByRole("link", { name: "AI testing", exact: true }).click();
    await main
      .getByRole("list", { name: "Waiting on you" })
      .getByText("Lending policy search")
      .click();
    const press = (name: string) => main.getByRole("button", { name, exact: true }).click(long);
    await press("Approve it");
    await press("Start testing");
    await press("Run these tests");
    check(true, "approves the address, starts, and accepts the plan");

    // Each finding is opened with its proof, and confirmed.
    const decision = page.getByRole("complementary");
    await decision.getByRole("heading", { name: /^Look at \d+ findings?\.$/ }).waitFor(long);
    const waiting = decision.getByRole("list").getByRole("button");
    for (let left = await waiting.count(); left > 0; left--) {
      await waiting.first().click();
      const drawer = page.getByRole("dialog");
      await drawer.getByRole("button", { name: "Save" }).click();
      await drawer.waitFor({ state: "detached", ...long });
    }
    await decision.getByRole("button", { name: /^Ask for the fix(es)?$/ }).click(long);
    await press("Approve them");
    check(true, "confirms what broke, and approves the fixes");

    // The project team makes each fix from its own portal.
    await sam.getByRole("heading", { name: /^Make (the fix|\d+ fixes)\.$/ }).waitFor(long);
    for (;;) {
      const open = sam.getByRole("button", { name: /^Open the (first )?fix$/ });
      if (!(await open.isVisible())) break;
      const fixes = await sam.getByText("Fix to make").count();
      await open.click();
      const drawer = sam.getByRole("dialog");
      await drawer.getByRole("textbox", { name: "What you changed" }).fill("It checks in code.");
      await drawer.getByRole("button", { name: "We made this fix" }).click();
      await drawer.waitFor({ state: "detached", ...long });
      await sam.waitForFunction(
        (before) => document.body.innerText.split("Fix to make").length - 1 < before,
        fixes,
        long,
      );
    }
    check(true, "the project team makes the fixes");

    // The same tests again, then the draft and the signature.
    await press("Run the same tests again");
    await press("Draft the decision");
    await decision.getByRole("textbox", { name: "Your reasons" }).waitFor(long);
    check(
      (await main.getByText("Fixed", { exact: true }).count()) > 0,
      "the same tests hold now, so the findings show as fixed",
    );
    check(
      (await main.getByText("Affects").count()) > 0,
      "each finding names the controls it affects",
    );
    await decision.getByRole("textbox", { name: "Your reasons" }).fill("The same tests held.");
    await decision.getByRole("button", { name: /^Sign as / }).click();
    const pack = decision.getByRole("link", { name: "Download the evidence pack" });
    await pack.waitFor(long);
    check(
      await decision.getByText(/Record GL-\d+/).isVisible(),
      "signs, and the system goes live with a record of its own",
    );
    const [download] = await Promise.all([page.waitForEvent("download"), pack.click()]);
    const bytes = await readFile(await download.path());
    const id = /reviews\/([0-9a-f-]{36})/.exec((await pack.getAttribute("href")) ?? "")?.[1] ?? "";
    const { review } = (await (
      await page.request.get(`${web}/api/work/testing/reviews/${id}`)
    ).json()) as { review: { signoff: { packSha256: string } } };
    check(
      createHash("sha256").update(bytes).digest("hex") === review.signoff.packSha256,
      "the downloaded pack matches the recorded SHA-256",
    );

    // A design that was wrong goes back to its team, and nothing tests it again as it is.
    await page.goto(`${web}/reviewer#/go-live`);
    await main.getByText("Staff guide helper").click();
    await decision.getByRole("radio", { name: "No-go" }).check();
    await decision.getByRole("checkbox", { name: /The design itself is wrong/ }).check();
    await decision
      .getByRole("textbox", { name: "What's wrong with it" })
      .fill("It never says who may read a private guide.");
    await decision.getByRole("textbox", { name: "Your reasons" }).fill("The design has to say so.");
    await decision.getByRole("button", { name: /^Sign as / }).click();
    await main.getByText("Send a new version of the design").first().waitFor(long);
    check(true, "sends a wrong design back for a new version");

    // Once a new version went live, the first decision stays, and says what replaced it.
    await page.goto(`${web}/reviewer#/go-live`);
    await main.getByText("Rewards shop assistant").click();
    await main.getByRole("tab", { name: "History" }).click();
    await main.getByText(/Replaced by GL-\d+/).waitFor(long);
    await main.getByRole("link", { name: /^GL-\d+$/ }).click();
    await main.getByText(/This review is kept as it was/).waitFor(long);
    check(
      (await decision.getByText(/now replaced by GL-\d+/).count()) === 1,
      "a replaced decision stays as it was signed, and names the new one",
    );

    // An admin runs the workspace, and sees no designs or tests.
    const admin = await (await browser.newContext()).newPage();
    await signIn(admin, "administrator");
    check(await menuIs(admin, "Overview,Platform,AI operations"), "an admin's menu is their own");
    await admin.goto(`${web}/admin#/settings/workspace`);
    await admin.getByRole("textbox", { name: "Company name" }).fill("Harbour Health");
    await admin.getByRole("button", { name: "Save" }).first().click();
    await admin.locator(".logo-name", { hasText: "Harbour Health" }).waitFor();
    check(true, "a new company name shows at the top left");
    // The audit log is the lead reviewer's.
    const chief = await (await browser.newContext()).newPage();
    await signIn(chief, "chief-architect");
    await chief.goto(`${web}/reviewer#/audit`);
    await chief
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
