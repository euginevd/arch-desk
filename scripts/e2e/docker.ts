/**
 * npm run e2e:docker [-- --runs 2] [--health-assist ../health-assist]
 *
 * The whole review (e2e/drive.ts) on the real stack, with the real model: health-assist from its
 * own repo in Docker with both review gaps open, and arch-desk's database, API and engine in
 * Docker on health-assist's network. Each run starts both stacks from nothing (fresh volumes) and tears
 * them down after, so the second run finds the gaps open again.
 *
 * Needs ANTHROPIC_API_KEY and ANTHROPIC_WORKSPACE_ID in the environment: both the reviewer and
 * health-assist's agent call the model. The model calls cost money; the README says how much.
 * Everything else (database passwords, session key, health-assist's service keys and its review
 * token, health-assist #7) is made up fresh for the run and never written to disk.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drive } from "./drive.ts";

const arg = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const root = fileURLToPath(new URL("../../", import.meta.url));
const health = resolve(arg("health-assist") ?? resolve(root, "../health-assist"));
const RUNS = Number(arg("runs") ?? 2);

// health-assist's own agents only take an API key, so this can't keep to a Claude plan.
if (process.env.EVALS_ON === "plan") {
  console.error(
    "EVALS_ON is plan, and health-assist's agents can't run on a Claude plan. This run needs an API key.",
  );
  process.exit(2);
}
const key = process.env.ANTHROPIC_API_KEY ?? "";
const workspace = process.env.ANTHROPIC_WORKSPACE_ID ?? "";
if (!key || !workspace) {
  console.error(
    "Set ANTHROPIC_API_KEY and ANTHROPIC_WORKSPACE_ID first: the reviewer and health-assist's agent both call the model.\n" +
      "For a run with no model and no Docker, use npm run e2e:local.",
  );
  process.exit(2);
}
if (!existsSync(resolve(health, "docker-compose.yml"))) {
  console.error(`No health-assist checkout at ${health}. Pass --health-assist <path>.`);
  process.exit(2);
}

const secret = () => randomBytes(32).toString("hex");
// health-assist's review token (#7): the reviewer sends it, and health-assist acts as M-1001.
const reviewToken = secret();
const env = {
  ...process.env,
  ENVIRONMENT: "local",
  LOCAL_SIGN_IN: "true",
  POSTGRES_USER: "e2e",
  POSTGRES_PASSWORD: secret(),
  POSTGRES_DB: "e2e",
  // health-assist
  HEALTH_API_KEY: secret(),
  CONTEXT_IVY_KEY: secret(),
  CONTEXT_CLAIMS_KEY: secret(),
  CONTEXT_COPILOT_KEY: secret(),
  OPEN_GAPS: '["cross_policy_claims","unchecked_output"]',
  REVIEW_TOKEN: reviewToken,
  // arch-desk
  SEED_DEMO: "true",
  SESSION_KEY: secret(),
  ENDPOINT_KEY: secret(),
  DATA_KEY: secret(),
};

const compose = (cwd: string, files: string[], args: string[]) => {
  const all = ["compose", ...files.flatMap((f) => ["-f", f]), ...args];
  console.log(`$ (${cwd === root ? "arch-desk" : "health-assist"}) docker ${all.join(" ")}`);
  const run = spawnSync("docker", all, { cwd, env, stdio: "inherit" });
  if (run.status !== 0) throw new Error(`docker ${args[0] ?? ""} failed (${String(run.status)})`);
};
const desk = (args: string[]) =>
  compose(
    root,
    [
      "deploy/container/compose.yml",
      "deploy/container/compose.review.yml",
      "deploy/container/compose.e2e.yml",
    ],
    args,
  );
const target = (args: string[]) => compose(health, ["docker-compose.yml"], args);

const down = () => {
  for (const stop of [desk, target]) {
    try {
      stop(["down", "--volumes", "--remove-orphans"]);
    } catch (caught) {
      console.error((caught as Error).message);
    }
  }
};

let failed = 0;
const costs: { tokens: number | null; seconds: number }[] = [];
for (let run = 1; run <= RUNS; run++) {
  console.log(`\nrun ${String(run)} of ${String(RUNS)}`);
  try {
    down();
    target(["up", "--build", "--wait", "postgres", "context", "api", "agent"]);
    desk(["up", "--build", "--wait", "web", "app"]);
    const result = await drive({
      api: "http://127.0.0.1:8100",
      endpoint: "http://health-assist-api-1:8000",
      token: reviewToken,
      phaseSeconds: 900,
    });
    console.log(
      `run ${String(run)}: ${result.failed ? "FAILED" : "passed"} in ${result.seconds.toFixed(0)}s, ` +
        `${result.tokens === null ? "?" : String(result.tokens)} reviewer tokens`,
    );
    costs.push({ tokens: result.tokens, seconds: result.seconds });
    failed += result.failed;
  } catch (caught) {
    console.log(`FAIL run ${String(run)}: ${(caught as Error).message}`);
    failed++;
  } finally {
    down();
  }
}
console.log(failed ? `\n${String(failed)} checks failed` : `\nAll ${String(RUNS)} runs passed`);
console.log(JSON.stringify({ runs: costs }));
process.exit(failed ? 1 : 0);
