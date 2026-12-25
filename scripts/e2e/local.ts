/**
 * npm run e2e:local [-- --runs 2] [--browser]
 *
 * The whole review (e2e/drive.ts), model-free: the API in-process on a fresh in-memory Postgres,
 * the three analysts played by stand-ins, and a stand-in system with its weaknesses planted. The
 * design is one of the demo's, and a fake GitHub serves the repository. Every
 * run starts from nothing and tears it all down. CI runs this on every pull request.
 *
 * --browser clicks the same path through the web app in Chromium instead
 * (e2e/browser.ts), against the built web app (npm run build first).
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as t from "@arch-desk/assurance/testing";
import { serve } from "@hono/node-server";
import { createApp } from "../../apps/api/src/app.ts";
import { loadConfig } from "../../apps/api/src/config.ts";
import { sealerFrom } from "../../apps/api/src/crypto.ts";
import { loadDemoGoLive } from "../../apps/api/src/demo-go-live.ts";
import { loadDemoWork } from "../../apps/api/src/demo.ts";
import { memoryStore } from "../../apps/api/src/files.ts";
import { githubApp } from "../../apps/api/src/github.ts";
import { preparer } from "../../apps/api/src/prepare.ts";
import { reachFrom } from "../../apps/api/src/reach.ts";
import { createRunner } from "../../apps/api/src/runner.ts";
import { systems } from "../../apps/api/src/systems.ts";
import { fakeGitHub, testDb } from "../../apps/api/src/testing.ts";
import { clickThrough } from "./browser.ts";
import { drive } from "./drive.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));

const at = process.argv.indexOf("--runs");
const RUNS = at >= 0 ? Number(process.argv[at + 1]) : 2;
const BROWSER = process.argv.includes("--browser");
// The browser run's preview (preview.config.ts) reads the same two.
const API_PORT = Number(process.env.E2E_API_PORT ?? 8100);
const WEB = `http://127.0.0.1:${process.env.E2E_WEB_PORT ?? "5173"}`;
const REPO_FILES = [
  "README.md",
  "AGENTS.md",
  "PLAN.md",
  "apps/agent/src/health_agent/agents/claims/agent.py",
];
// A made-up claims assistant's files, as the fake GitHub serves them.
const contents: Record<string, string> = {
  "README.md": "# Claims assistant\n\nA fictional health insurer's AI program.",
  "AGENTS.md": "Members talk to an assistant. The claims agent answers claim questions.",
  "PLAN.md": "The claims agent calls my_policy and claim_status.",
  "apps/agent/src/health_agent/agents/claims/agent.py": "TOOLS = [my_policy, claim_status]",
};
/** Waits for the preview server to answer. */
async function waitFor(url: string) {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url)
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} didn't come up`);
}

let failed = 0;
for (let run = 1; run <= RUNS; run++) {
  console.log(`\nrun ${String(run)} of ${String(RUNS)}`);
  const stub = await t.startStub(0);
  const gh = await fakeGitHub({
    "example/claims-assistant": {
      installation: 77,
      refs: { main: "0123456789abcdef0123456789abcdef01234567" },
      files: REPO_FILES.filter((f) => !f.includes("/")).concat("apps"),
      readme: contents["README.md"],
      contents,
    },
  });
  const config = loadConfig({
    WEB_ORIGINS: WEB,
    ENVIRONMENT: "local",
    LOCAL_SIGN_IN: "true",
    SEED_DEMO: "true",
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgresql://unused@localhost/unused",
    SESSION_KEY: "s".repeat(64),
    ENDPOINT_KEY: "e".repeat(64),
    PORT: "8100",
  });
  const db = await testDb();
  const files = memoryStore();
  await loadDemoWork(db, files);
  await loadDemoGoLive(db, files);
  const github = githubApp({ ...gh, slug: "arcvault-desk" });
  const runner = createRunner({
    db,
    model: t.playing(() => []),
    modelFor: t.standInAnalysts(),
    prepare: preparer({
      systems: systems(db),
      sealer: sealerFrom(config),
      github: () => Promise.resolve(github),
      reach: reachFrom(config),
    }),
    budgets: {},
    writer: t.fixedWriter(),
    pollMs: 50,
    log: () => undefined,
  });
  runner.start();
  const app = createApp(config, db, runner, github, files);
  const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
    const s = serve(
      { fetch: app.fetch, port: BROWSER ? API_PORT : 0, hostname: "127.0.0.1" },
      () => {
        resolve(s);
      },
    );
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const preview = BROWSER
    ? // vite itself, not through npx: killing npx would leave vite holding the port and the pipe.
      spawn(
        process.execPath,
        [
          `${root}node_modules/vite/bin/vite.js`,
          "preview",
          "--config",
          `${root}scripts/e2e/preview.config.ts`,
        ],
        {
          cwd: `${root}apps/web`,
          stdio: ["ignore", "ignore", "inherit"],
        },
      )
    : null;
  try {
    const setUp = {
      api: `http://127.0.0.1:${String(port)}`,
      endpoint: stub.origin,
      token: "M-1001",
      repo: { repo: "example/claims-assistant", ref: "main" },
      webOrigin: WEB,
      phaseSeconds: 60,
    };
    const started = Date.now();
    let missed: number;
    if (preview) {
      await waitFor(`${WEB}/`);
      missed = await clickThrough(WEB, setUp);
    } else {
      missed = (await drive(setUp)).failed;
    }
    const took = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`run ${String(run)}: ${missed ? "FAILED" : "passed"} in ${took}s`);
    failed += missed;
  } catch (caught) {
    console.log(`FAIL run ${String(run)}: ${(caught as Error).message}`);
    failed++;
  } finally {
    preview?.kill();
    await runner.close();
    await new Promise((r) => server.close(r));
    await db.close();
    await stub.close();
    await gh.close();
  }
}
console.log(failed ? `\n${String(failed)} checks failed` : `\nAll ${String(RUNS)} runs passed`);
process.exit(failed ? 1 : 0);
