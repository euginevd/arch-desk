/**
 * node scripts/e2e/accessibility.ts     (npm run build first)
 *
 * NFR-06, WCAG 2.2 level AA. It opens every page of the demo in a real browser, at a laptop's size
 * and a phone's: each portal's sign-in page, then each portal's pages as the person who works there.
 * On each one it:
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
import { loadDemoThreats, loadDemoWork } from "../../apps/api/src/demo.ts";
import { loadDemoPortfolio } from "../../apps/api/src/demo-portfolio.ts";
import { loadDemoGoLive } from "../../apps/api/src/demo-go-live.ts";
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
/** A portal's first page has the portal's own address. */
const FIRST: Partial<Record<string, string>> = {
  requester: "/requester",
  home: "/reviewer",
  overview: "/admin",
};
const SETTINGS = ["workspace", "features", "people", "model"];

interface Person {
  /** For the lines this prints. */
  name: string;
  /** Their portal's sign-in page, and the button on it. */
  door?: { path: string; button: RegExp };
  /** Someone with no button there: the demo account to sign in as. */
  account?: string;
  /** Their pages. A design's or a decision's is found from the server, which only lists theirs. */
  pages: string[];
  lists?: { from: string; page: string }[];
  /** What opens over a page. */
  over?: (page: Page) => Promise<void>;
}
const PEOPLE: Person[] = [
  {
    name: "requester",
    door: { path: "/requester", button: /^Continue as Sam/ },
    pages: [
      "requester",
      "requests",
      "requests/D-0006/messages",
      "standards",
      "passkeys",
      "requests/D-0007/go-live",
    ],
    lists: [{ from: "designs", page: "requests" }],
    over: starting,
  },
  {
    name: "architect",
    door: { path: "/reviewer", button: /^Continue as Alex/ },
    pages: [
      ...["home", "designs", "decisions", "standards"],
      ...["go-live", "go-live/D-0008", "go-live/D-0009", "portfolio", "portfolio/PP-0001"],
    ],
    lists: [
      { from: "designs", page: "designs" },
      { from: "decisions", page: "decisions" },
    ],
    over: async (page) => {
      await search(page);
      await signingAndDesk(page);
      await threatModels(page);
      await thePlan(page);
    },
  },
  {
    name: "chief architect",
    account: "chief-architect",
    pages: ["governance", "standards", "decisions", "audit"],
  },
  {
    name: "admin",
    door: { path: "/admin", button: /^Continue as Jordan/ },
    pages: [
      ...["overview", "standards/connection"],
      ...SETTINGS.filter((each) => each !== "model").map((each) => `settings/${each}`),
    ],
  },
  {
    name: "operator",
    account: "operator",
    pages: ["overview", "agents", "agents/models", "security", "settings/model"],
  },
  { name: "rules owner", account: "rules-owner", pages: ["standards", "standards/connection"] },
  {
    name: "risk and audit",
    account: "risk-audit",
    pages: ["audit", "decisions"],
  },
  { name: "every role", account: "demo-user", pages: [], over: portalMenu },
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
await loadDemoThreats(db);
await loadDemoPortfolio(db);
await loadDemoGoLive(db, files);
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
      // A button that covers its whole card draws its ring there, with ::after.
      const shows = (style: CSSStyleDeclaration) =>
        (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) ||
        style.boxShadow !== "none";
      const cover = getComputedStyle(el, "::after");
      const ring =
        (cover.content !== "none" && shows(cover)) ||
        [el, el.parentElement, el.closest("label")].some(
          (each) => !!each && shows(getComputedStyle(each)),
        );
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

const SIZES = [
  ["laptop", 1440, 900],
  ["phone", 390, 844],
] as const;
async function look(page: Page, where: string) {
  for (const [name, width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await axe(page, `${where} (${name})`);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 0) problems.push(`${where}: ${String(over)} pixels too wide at 320`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await keyboard(page, where);
}

/** A requester's upload, and a draft that has just been started. */
async function starting(page: Page) {
  await page.goto(`${WEB}/requester`);
  await page.getByRole("button", { name: "Upload solution design" }).click();
  await page.getByRole("dialog", { name: "Upload solution design" }).waitFor();
  await axe(page, "upload (laptop)");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Draft solution design" }).click();
  await page.getByRole("region", { name: "Your solution design" }).waitFor();
  await look(page, "draft");
  await page.getByRole("button", { name: "Skip to the questions" }).click();
  await page.getByRole("button", { name: "More" }).click();
  await axe(page, "draft, a question (laptop)");
}
async function search(page: Page) {
  await page.goto(`${WEB}/reviewer`);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("dialog", { name: "Search" }).waitFor();
  await axe(page, "search (laptop)");
  await page.keyboard.press("Escape");
}
/** The design that waits for a signature: the form, each tab, and one finding open beside it. */
async function signingAndDesk(page: Page) {
  await search(page);
  await page.goto(`${WEB}/reviewer#/designs/D-0006/sign`);
  await page.getByRole("textbox", { name: "Your reasons" }).waitFor();
  await axe(page, "signing (laptop)");
  await page.goto(`${WEB}/reviewer#/designs/D-0006`);
  await page.getByRole("link", { name: "Review and decide" }).waitFor();
  const tabs = page.getByRole("main").getByRole("tab");
  for (const tab of await tabs.all()) {
    await tab.click();
    await axe(page, `signing, ${await tab.innerText()} (laptop)`);
  }
  await tabs.first().click();
  await page.getByRole("button", { name: "Ask or see more" }).first().click();
  await page.getByRole("dialog").waitFor();
  await axe(page, "one finding (laptop)");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("banner").first().getByRole("button", { name: /Desk/i }).click();
  await page.waitForTimeout(400);
  await axe(page, "Ask the desk (laptop)");
}
/** The threats, with everything in them open. Then a design with none, from the button to the end. */
async function threatModels(page: Page) {
  const open = async (design: string) => {
    await page.goto("about:blank");
    await page.goto(`${WEB}/reviewer#/designs/${design}`);
    await page.getByRole("tab", { name: /^Threats/ }).click();
  };
  const everything = async (where: string) => {
    await page.getByRole("list", { name: /^Threats, the highest/ }).waitFor();
    for (const each of await page.locator(".threat-model summary").all()) await each.click();
    await look(page, where);
  };
  await open("D-0006");
  await everything("the threat model");

  engine.start();
  await page.waitForTimeout(300);
  await open("D-0001");
  const start = page.getByRole("button", { name: "Start the threat model" });
  await start.waitFor();
  await look(page, "no threat model yet");
  await start.click();
  await everything("a threat model just written");
}
/** The newest plan: each tab, and one change and one system open beside it. */
async function thePlan(page: Page) {
  await page.goto(`${WEB}/reviewer#/portfolio`);
  await page.getByRole("list", { name: "The changes, in order" }).waitFor();
  const tabs = page.getByRole("main").getByRole("tab");
  for (const tab of await tabs.all()) {
    await tab.click();
    await axe(page, `the plan, ${await tab.innerText()} (laptop)`);
  }
  for (const name of [/^The plan$/, /^Systems/]) {
    await tabs.filter({ hasText: name }).click();
    await page.getByRole("tabpanel").getByRole("button").first().click();
    await page.getByRole("dialog").waitFor();
    await axe(page, `one of ${String(name)} (laptop)`);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
  }
}
async function portalMenu(page: Page) {
  await page.goto(`${WEB}/reviewer`);
  await page.getByRole("button", { name: "Reviewer portal" }).click();
  await page.getByRole("list", { name: "Portals" }).waitFor();
  await axe(page, "the portal menu (laptop)");
}

/** Signs in: at their portal's own page, checking that page too, or straight through the API. */
async function signIn(page: Page, { name, door, account }: Person) {
  if (door) {
    await page.goto(`${WEB}${door.path}`);
    const button = page.getByRole("button", { name: door.button });
    await button.waitFor();
    await look(page, `sign-in, ${name}`);
    await button.click();
  } else {
    const res = await page.request.post(`${WEB}/api/work/test-sign-in`, {
      data: { account },
      headers: { origin: WEB },
    });
    if (!res.ok()) throw new Error(`sign in as ${name}: ${String(res.status())}`);
    await page.goto(WEB);
  }
  await page.getByRole("navigation", { name: "Main" }).waitFor();
}

const browser = await chromium.launch();
try {
  for (const person of PEOPLE) {
    const context = await browser.newContext({ reducedMotion: "reduce" });
    const page = await context.newPage();
    await signIn(page, person);
    const pages = [...person.pages];
    for (const list of person.lists ?? []) {
      const found = (await (await page.request.get(`${WEB}/api/work/${list.from}`)).json()) as {
        id: string;
      }[];
      if (!found.length) problems.push(`${person.name}: no ${list.from} to open`);
      pages.push(...found.map(({ id }) => `${list.page}/${id}`));
    }
    for (const each of pages) {
      const where = `${each}, ${person.name}`;
      // Only what's after the # changes, so a blank page comes between. Else this would look at the
      // last page, or at one that's still loading.
      await page.goto("about:blank");
      await page.goto(`${WEB}/reviewer#/${each}`);
      const title = page.locator("main h1").first();
      await title.waitFor();
      await page.waitForLoadState("networkidle");
      await page.waitForFunction(() => !document.querySelector("main .loading, main .skeleton"));
      // A page that sends them somewhere else, or isn't theirs, would pass without being looked at.
      const address = FIRST[each] ?? `#/${each}`;
      if (!page.url().endsWith(address) || /no page here/.test(await title.innerText())) {
        problems.push(`${where}: didn't open`);
        continue;
      }
      await look(page, where);
    }
    // What's missing is one more problem, so the ones found already are still listed.
    await person.over?.(page).catch((caught: unknown) => {
      problems.push(
        `${person.name}: ${(caught as Error).message.split("\n").slice(0, 4).join(" ")}`,
      );
    });
    await context.close();
  }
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
