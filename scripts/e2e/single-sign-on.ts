/**
 * node scripts/e2e/single-sign-on.ts [--shots <folder>]     (npm run build first)
 *
 * Single sign-on in a real browser (Playwright's Chromium), start to finish: the built web app with
 * the headers it has in production, the API on a fresh in-memory Postgres, and a stand-in for the
 * organisation's provider. The app is on localhost and the provider on 127.0.0.1, so the browser
 * treats them as two sites, and its cookie rules are the real ones. No model is called.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import type { Page } from "playwright";
import { preview } from "vite";
import { createApp } from "../../apps/api/src/app.ts";
import { loadConfig } from "../../apps/api/src/config.ts";
import { designs } from "../../apps/api/src/designs.ts";
import { loadDemoWork } from "../../apps/api/src/demo.ts";
import { loadDemoGoLive } from "../../apps/api/src/demo-go-live.ts";
import { memoryStore } from "../../apps/api/src/files.ts";
import { passkeyData } from "../../apps/api/src/passkeys.ts";
import { testDb } from "../../apps/api/src/testing.ts";
import { fakeProvider } from "../../apps/api/src/testing-provider.ts";

const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");

const root = fileURLToPath(new URL("../../apps/web", import.meta.url));
const API_PORT = Number(process.env.E2E_API_PORT ?? 8133);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5233);
const WEB = `http://localhost:${String(WEB_PORT)}`;
const at = process.argv.indexOf("--shots");
const shots = at >= 0 ? process.argv[at + 1] : undefined;

const provider = await fakeProvider({
  redirectUri: `${WEB}/api/work/sso/callback`,
  accounts: [
    ["1", "Noor Haddad", "noor@example.org", ["named_architect"]],
    ["2", "Lee Park", "lee@example.org", ["project_team"]],
    ["3", "Kit Moss", "kit@example.org", []],
    ["4", "Nia Okafor", "nia.okafor@example.org", ["administrator"]],
  ].map(([oid, name, username, roles]) => ({ oid, name, username, roles })) as never,
});
const config = loadConfig({
  ENVIRONMENT: "local",
  COOKIE_SECURE: "false",
  DATABASE_URL: "postgresql://unused@localhost/unused",
  SESSION_KEY: "s".repeat(64),
  WEB_ORIGINS: WEB,
  ...provider.env,
});
const db = await testDb();
const files = memoryStore();
await loadDemoWork(db, files);
await loadDemoGoLive(db, files);
const server = serve({
  fetch: createApp(config, db, null, null, files).fetch,
  port: API_PORT,
  hostname: "127.0.0.1",
});
const nginx = readFileSync(join(root, "nginx.conf"), "utf8");
const headers = Object.fromEntries(
  [...nginx.matchAll(/add_header (\S+) "(.+)" always;/g)].map((m) => [m[1] ?? "", m[2] ?? ""]),
);
const web = await preview({
  root,
  logLevel: "error",
  preview: {
    host: "127.0.0.1",
    port: WEB_PORT,
    strictPort: true,
    headers,
    proxy: { "/api": `http://127.0.0.1:${String(API_PORT)}` },
  },
});

const browser = await chromium.launch();
let failed = 0;
const check = (ok: boolean, what: string) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const someone = async () =>
  (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const shot = async (page: Page, name: string) => {
  if (!shots) return;
  for (const [width, height] of [
    [1680, 1262],
    [1440, 900],
    [1366, 768],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: join(shots, `${name}-${String(width)}.png`) });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
};
const workLogin = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Sign in with your work login" }).click();
  await page.getByRole("link", { name }).click();
};
const says = (page: Page, words: string | RegExp) =>
  page
    .getByText(words)
    .first()
    .waitFor({ timeout: 10_000 })
    .then(() => true)
    .catch(() => false);

try {
  // ---- A new person, let in on a sign-in from this morning.
  const noor = await someone();
  await noor.goto(`${WEB}/#/decisions`);
  await noor.getByRole("button", { name: "Sign in with your work login" }).waitFor();
  await shot(noor, "sign-in");
  provider.twist({ claims: { auth_time: Math.floor(Date.now() / 1000) - 4 * 3600 } });
  await workLogin(noor, "Noor Haddad");
  await noor.getByRole("navigation", { name: "Main" }).waitFor();
  provider.twist({});
  check(noor.url() === `${WEB}/#/decisions`, "signs in, and lands on the page they wanted");
  const cookies = await noor.context().cookies(`${WEB}/api/work/me`);
  check(
    cookies.some((c) => c.name === "ad_session" && c.sameSite === "Strict" && c.httpOnly),
    "the session cookie is Strict and HttpOnly",
  );
  const me = (await (await noor.request.get(`${WEB}/api/work/me`)).json()) as { roles: string[] };
  check(me.roles.join() === "named_architect", "has the role the provider gave");

  // ---- Signing needs a sign-in from the last ten minutes, in another window.
  const { rows } = await db.query<{ id: string; design_id: string }>(
    "SELECT id, design_id FROM decision_records WHERE status = 'draft' ORDER BY id LIMIT 1",
  );
  const design = rows[0]?.design_id ?? "";
  // Its high finding has to be settled before anyone signs.
  await designs(db).acceptFinding("health-assist", rows[0]?.id ?? "", "F-03", {
    reason: "An analyst checks every draft until then.",
    endsOn: new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10),
    byId: "p-alex",
  });
  await noor.goto(`${WEB}/#/designs/${design}/sign`);
  await noor.getByRole("textbox", { name: "Your reasons" }).fill("It does its job.");
  const sign = noor.getByRole("button", { name: "Sign as Noor Haddad" });
  await sign.click();
  const again = noor.getByRole("dialog", { name: "Sign in again" });
  await again.waitFor();
  await shot(noor, "sign-in-again");
  const inOther = async (name: string) => {
    const [other] = await Promise.all([
      noor.waitForEvent("popup"),
      again.getByRole("button", { name: "Use your work login" }).click(),
    ]);
    // They're already signed in there, and it asks all the same.
    const closed = other.waitForEvent("close", { timeout: 10_000 }).then(
      () => true,
      () => false,
    );
    await other.getByRole("link", { name }).click();
    return closed;
  };
  await inOther("Lee Park");
  check(await says(noor, /a different person's sign-in/), "won't sign on someone else's sign-in");
  const drafts = async () =>
    (
      await db.query("SELECT 1 FROM decision_records WHERE design_id = $1 AND status = 'draft'", [
        design,
      ])
    ).rows.length;
  check((await drafts()) === 1, "nothing is signed yet");
  check(await inOther("Noor Haddad"), "the other window closes itself");
  await again.waitFor({ state: "detached" });
  await sign.waitFor({ state: "detached", timeout: 10_000 });
  check((await drafts()) === 0, "signs by itself after that, with what they'd written");

  // ---- No role, and nobody new.
  const kit = await someone();
  await kit.goto(WEB);
  await workLogin(kit, "Kit Moss");
  check(await says(kit, /You don't have a role in arch-desk/), "someone with no role is told so");
  await shot(kit, "no-role");
  await workLogin(kit, "Cancel");
  check(await says(kit, "The sign-in was cancelled."), "a cancelled sign-in says so");

  // ---- A project team's person, on no team yet.
  const lee = await someone();
  await lee.goto(WEB);
  await workLogin(lee, "Lee Park");
  check(await says(lee, /not on a project team yet/), "someone on no team is told so");
  await shot(lee, "no-team");

  // ---- Someone who's already here, through their own one-time link.
  const { token } = await passkeyData(db).enrol({ id: "p-sam", orgId: "health-assist" }, null);
  const nia = await someone();
  await nia.goto(`${WEB}/#/enrol/${token}`);
  await nia.getByText(/This link adds a passkey/).waitFor();
  await shot(nia, "one-time-link");
  await workLogin(nia, "Nia Okafor");
  await nia.getByRole("navigation", { name: "Main" }).waitFor();
  await nia.goto(`${WEB}/#/settings/people`);
  const row = nia.getByRole("listitem").filter({ hasText: "nia.okafor@example.org" });
  await row.waitFor();
  check(
    /roles from their work login/.test((await row.textContent()) ?? ""),
    "they're the same person here, and People shows where their role comes from",
  );
  await shot(nia, "people");
  await nia.getByRole("button", { name: "Change Lee Park" }).click();
  await shot(nia, "person");
} finally {
  await browser.close();
  await web.close();
  await new Promise((done) => server.close(done));
  await provider.close();
  await db.close();
}
console.log(failed ? `\n${String(failed)} checks failed` : "\nAll passed");
process.exit(failed ? 1 : 0);
