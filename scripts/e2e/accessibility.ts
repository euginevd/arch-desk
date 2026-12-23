/**
 * node scripts/e2e/accessibility.ts     (npm run build first)
 *
 * NFR-06, WCAG 2.2 level AA. It opens every page of the demo in a real browser, at a laptop's size
 * and a phone's, and on each one:
 * - runs axe-core's rules for levels A and AA, and its best practice for landmarks and headings
 * - checks that nothing scrolls sideways at 320 pixels wide (1.4.10)
 * - goes through the page with the Tab key, and checks that focus moves on, shows, and isn't under
 *   the bar at the top (2.1.1, 2.1.2, 2.4.7, 2.4.11)
 * A program can't check all of WCAG. What a person still has to look at is in docs/requirements.md.
 * It exits 1 if anything fails. No model is called.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import type { Page } from "playwright";
import { preview } from "vite";
import { createApp } from "../../apps/api/src/app.ts";
import { loadConfig } from "../../apps/api/src/config.ts";
import { loadDemoWork } from "../../apps/api/src/demo.ts";
import { memoryStore } from "../../apps/api/src/files.ts";
import { createLoop } from "../../apps/api/src/loop.ts";
import { testDb } from "../../apps/api/src/testing.ts";
import { threatModelWriter } from "../../apps/api/src/threat-model-jobs.ts";
import { THREAT_MODEL } from "../../apps/api/src/threat-models.ts";
import { standInTeam } from "../../teams/architecture/src/testing.ts";

const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
const AXE = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const API_PORT = Number(process.env.E2E_API_PORT ?? 8134);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5234);
const WEB = `http://localhost:${String(WEB_PORT)}`;
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const SETTINGS = ["workspace", "teams", "people", "model", "rules", "audit"];
const PAGES = [
  "home",
  "designs",
  ...["1", "2", "3", "4", "5", "6"].map((n) => `designs/D-000${n}`),
  "decisions",
  "standards",
  "agents",
  "testing",
  ...SETTINGS.map((each) => `settings/${each}`),
];

const db = await testDb();
const files = memoryStore();
const config = loadConfig({
  ENVIRONMENT: "local",
  LOCAL_SIGN_IN: "true",
  SEED_DEMO: "true",
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgresql://unused@localhost/unused",
  SESSION_KEY: "s".repeat(64),
  WEB_ORIGINS: WEB,
});
await loadDemoWork(db, files);
const server = serve({
  fetch: createApp(config, db, null, null, files).fetch,
  port: API_PORT,
  hostname: "127.0.0.1",
});
const web = await preview({
  root: fileURLToPath(new URL("../../apps/web", import.meta.url)),
  logLevel: "error",
  preview: {
    host: "127.0.0.1",
    port: WEB_PORT,
    strictPort: true,
    proxy: { "/api": `http://127.0.0.1:${String(API_PORT)}` },
  },
});
// Starts when a page needs what an agent writes. A stand-in answers.
const engine = createLoop({
  db,
  handlers: { [THREAT_MODEL]: threatModelWriter({ modelsFor: () => standInTeam([]) }) },
  hasModel: true,
  pollMs: 50,
  log: () => undefined,
});

interface Broken {
  id: string;
  help: string;
  nodes: { html: string }[];
}
const problems: string[] = [];
let checked = 0;

async function axe(page: Page, where: string) {
  await page.evaluate(AXE);
  const broken = await page.evaluate(
    async (tags) =>
      (
        await (
          globalThis as unknown as {
            axe: { run: (options: object) => Promise<{ violations: Broken[] }> };
          }
        ).axe.run({ runOnly: { type: "tag", values: tags } })
      ).violations,
    TAGS,
  );
  checked++;
  for (const { id, help, nodes } of broken) {
    problems.push(`${where}: ${id}, ${help}. ${String(nodes.length)}: ${nodes[0]?.html ?? ""}`);
  }
}

/** Tabs through the whole page, and says what went wrong with where the focus was. */
async function keyboard(page: Page, where: string) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  const seen = new Set<string>();
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const all = [...document.querySelectorAll("*")];
      const box = el.getBoundingClientRect();
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const top = document.elementFromPoint(x, y);
      const ring = [el, el.parentElement, el.closest("label")].some((each) => {
        if (!each) return false;
        const style = getComputedStyle(each);
        return (
          (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) ||
          style.boxShadow !== "none"
        );
      });
      return {
        n: String(all.indexOf(el)),
        html: el.outerHTML.slice(0, 120),
        ring,
        hidden:
          box.width > 1 && !!top && !el.contains(top) && !top.contains(el) && !top.closest("label"),
      };
    });
    if (!at) return;
    if (seen.has(at.n)) {
      // Round to the start again: every stop has been seen.
      return;
    }
    seen.add(at.n);
    if (!at.ring) problems.push(`${where}: focus doesn't show on ${at.html}`);
    if (at.hidden) problems.push(`${where}: focus is covered on ${at.html}`);
  }
  problems.push(`${where}: Tab never came to the end`);
}

const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  const sizes = [
    ["laptop", 1440, 900],
    ["phone", 390, 844],
  ] as const;
  const look = async (where: string) => {
    for (const [name, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await axe(page, `${where} (${name})`);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    const over = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    if (over > 0) problems.push(`${where}: ${String(over)} pixels too wide at 320`);
    await page.setViewportSize({ width: 1440, height: 900 });
    await keyboard(page, where);
  };
  await page.goto(WEB);
  await page.getByRole("button", { name: "Continue as Casey" }).waitFor();
  await look("sign-in");
  await page.getByRole("button", { name: "Continue as Casey" }).click();
  await page.getByRole("navigation", { name: "Main" }).waitFor();
  for (const each of PAGES) {
    await page.goto(`${WEB}/#/${each}`);
    await page.locator("main h1").first().waitFor();
    await page.waitForLoadState("networkidle");
    await look(each);
  }
  // What opens over a page.
  await page.goto(`${WEB}/#/designs/D-0006`);
  await page.getByRole("button", { name: "Review and sign" }).click();
  await page.getByRole("dialog").waitFor();
  await axe(page, "signing (laptop)");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: /^Ask the desk/ }).click();
  await page.waitForTimeout(400);
  await axe(page, "Ask the desk (laptop)");
  await page.keyboard.press("Escape");

  // A design with its threat model written, and everything in it open.
  engine.start();
  await page.goto(`${WEB}/#/designs`);
  await page.goto(`${WEB}/#/designs/D-0006`);
  await page.getByRole("button", { name: "Ask for a threat model" }).click();
  await page.getByRole("list", { name: /^Threats/ }).waitFor();
  for (const each of await page.locator(".threat-model summary").all()) await each.click();
  await look("threat model");
} finally {
  await browser.close();
  await engine.close(0);
  await web.close();
  server.close();
  await db.close();
}
const unique = [...new Set(problems)];
for (const each of unique) console.log(`FAIL ${each}`);
console.log(`${String(checked)} checks with axe-core, ${String(unique.length)} problems`);
process.exit(unique.length ? 1 : 0);
