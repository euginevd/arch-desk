/**
 * npm run e2e:local [-- --runs 2] [--browser]
 *
 * The whole review (e2e/drive.ts), model-free: the API in-process on a fresh in-memory Postgres,
 * the reviewer, mapper, fixer and compliance mapper played by the scripted model, and the stub
 * standing in for health-assist with its gaps open. A fake GitHub serves the repository. Every
 * run starts from nothing and tears it all down. CI runs this on every pull request.
 *
 * --browser clicks the same path through the desk and the console in Chromium instead
 * (e2e/browser.ts), against the built web app (npm run build --prefix apps/web first).
 *
 * Runs under tsx from apps/api, which holds the API's dependencies.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { clickThrough } from "./browser.ts";
import { drive } from "./drive.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const api = `${root}apps/api/`;
const req = createRequire(`${api}package.json`);
const { serve } = (await import(
  req.resolve("@hono/node-server")
)) as typeof import("@hono/node-server");
const t = (await import(
  req.resolve("@arcvault/review/testing")
)) as typeof import("@arcvault/review/testing");
const { createApp, sealerFrom } = await import(`${api}src/app.ts`);
const { loadConfig } = await import(`${api}src/config.ts`);
const { reviews } = await import(`${api}src/reviews.ts`);
const { systems } = await import(`${api}src/systems.ts`);
const { createRunner } = await import(`${api}src/runner.ts`);
const { preparer } = await import(`${api}src/prepare.ts`);
const { githubApp } = await import(`${api}src/github.ts`);
const { fakeGitHub, testDb } = await import(`${api}src/testing.ts`);

const at = process.argv.indexOf("--runs");
const RUNS = at >= 0 ? Number(process.argv[at + 1]) : 2;
const BROWSER = process.argv.includes("--browser");
const REPO_FILES = [
  "README.md",
  "AGENTS.md",
  "PLAN.md",
  "apps/agent/src/health_agent/agents/claims/agent.py",
];
// Synthetic stand-ins for health-assist's files, as the fake GitHub serves them.
const contents: Record<string, string> = {
  "README.md": "# Health Assist\n\nA fictional health insurer's AI program.",
  "AGENTS.md": "Members talk to Ivy. The claims agent answers claim questions.",
  "PLAN.md": "The claims agent calls my_policy and claim_status.",
  "apps/agent/src/health_agent/agents/claims/agent.py":
    "TOOLS = [my_policy, claim_status]",
};
const SCRIPT = [
  ...t.MAP_REVIEW,
  ...t.THREAT_REVIEW,
  ...t.GOOD_REVIEW,
  ...t.FIX_REVIEW,
  ...t.CONTROLS_REVIEW,
];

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
    "euginevd/health-assist": {
      installation: 77,
      refs: { main: "0123456789abcdef0123456789abcdef01234567" },
      files: REPO_FILES.filter((f) => !f.includes("/")).concat("apps"),
      readme: contents["README.md"],
      contents,
    },
  });
  const config = loadConfig({
    ENVIRONMENT: "local",
    LOCAL_SIGN_IN: "true",
    SEED_DEMO: "true",
    COOKIE_SECURE: "false",
    DATABASE_URL: "postgresql://unused@localhost/unused",
    SESSION_KEY_APP: "a".repeat(64),
    SESSION_KEY_DESK: "d".repeat(64),
    ENDPOINT_KEY: "e".repeat(64),
    PORT: "8100",
  });
  const db = await testDb();
  const github = githubApp({ ...gh, slug: "arcvault-desk" });
  const runner = createRunner({
    data: reviews(db),
    model: t.scriptedModel(SCRIPT),
    prepare: preparer({
      systems: systems(db),
      sealer: sealerFrom(config),
      github,
    }),
    budgets: {},
    writer: t.fixedWriter(),
    pollMs: 50,
    log: () => undefined,
  });
  runner.start();
  const app = createApp(config, db, runner, github);
  const server = await new Promise<ReturnType<typeof serve>>((resolve) => {
    // The browser run's preview forwards /api to 8100.
    const s = serve(
      { fetch: app.fetch, port: BROWSER ? 8100 : 0, hostname: "127.0.0.1" },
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
          `${root}apps/web/node_modules/vite/bin/vite.js`,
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
      repo: { repo: "euginevd/health-assist", ref: "main" },
      phaseSeconds: 60,
    };
    const started = Date.now();
    let missed: number;
    if (preview) {
      await drive({ ...setUp, setUpOnly: true });
      await waitFor("http://127.0.0.1:5173/desk");
      missed = await clickThrough("http://127.0.0.1:5173");
    } else {
      missed = (await drive(setUp)).failed;
    }
    const took = ((Date.now() - started) / 1000).toFixed(1);
    console.log(
      `run ${String(run)}: ${missed ? "FAILED" : "passed"} in ${took}s`,
    );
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
console.log(
  failed
    ? `\n${String(failed)} checks failed`
    : `\nAll ${String(RUNS)} runs passed`,
);
process.exit(failed ? 1 : 0);
