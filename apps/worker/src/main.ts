import { startAgents } from "@arch-desk/api/agent-versions";
import { postgres } from "@arch-desk/api/db";
import { databaseTls } from "@arch-desk/api/db-tls";
import { failureOf, log } from "@arch-desk/api/log";
import { createLoop } from "@arch-desk/api/loop";
import { readSecretFiles } from "@arch-desk/api/secret-files";
import { checkDataKey, vaultFrom } from "@arch-desk/api/vault";
import { loadConfig } from "./config.ts";
import { handlersFor } from "./handlers.ts";
import { markAlive } from "./health.ts";

// The review engine. It takes jobs from the queue in the database and runs them side by side. It
// serves nothing, and the server migrates the database before this starts.

readSecretFiles();
const config = loadConfig(process.env);
startAgents();
const vault = vaultFrom(config);
const db = postgres(config.DATABASE_URL, { vault, ssl: databaseTls(config) });
// This stops the engine when the designs were sealed with a key it doesn't have.
await checkDataKey(db, vault);
const hasModel = config.PRACTICE_ANSWERS || config.ANTHROPIC_API_KEY !== undefined;
if (config.PRACTICE_ANSWERS) {
  log("engine-practice", {
    says: config.WRITING_HELP
      ? `PRACTICE_ANSWERS is on, and WRITING_HELP too: only the design writer calls a model, on ${
          config.CLAUDE_CODE_OAUTH_TOKEN ? "the owner's Claude plan" : "the API key"
        }`
      : "PRACTICE_ANSWERS is on: no model is called, and nothing is spent",
  });
} else if (!hasModel) {
  log("engine-no-model", { says: "No ANTHROPIC_API_KEY: reviews wait until one is set" });
}

const loop = createLoop({
  db,
  handlers: handlersFor(config, db),
  hasModel,
  concurrency: config.WORKER_CONCURRENCY,
  // Someone may be waiting on the page for a paragraph, so it looks often.
  pollMs: 250,
  onCheckIn: markAlive,
});
loop.start();
log("engine-started", { worker: loop.worker, count: config.WORKER_CONCURRENCY });

// An error nobody caught stops the engine, and Docker starts it again. Its own words can hold a
// design, so the log gets what it was and where.
process.on("uncaughtException", (error) => {
  log("engine-stopped", failureOf(error));
  process.exit(1);
});

// Docker stops the container with SIGTERM: take nothing new, let the work finish, and hand back
// what doesn't make it in time.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  log("engine-stopping", { worker: loop.worker });
  void loop
    .close(config.WORKER_GRACE_SECONDS * 1000)
    .then(() => db.close())
    .finally(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
