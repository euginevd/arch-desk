import { startAgents } from "@arch-desk/api/agent-versions";
import { postgres } from "@arch-desk/api/db";
import { createLoop } from "@arch-desk/api/loop";
import { readSecretFiles } from "@arch-desk/api/secret-files";
import { loadConfig } from "./config.ts";
import { handlersFor } from "./handlers.ts";
import { markAlive } from "./health.ts";

// The review engine. It takes jobs from the queue in the database and runs them side by side. It
// serves nothing, and the server migrates the database before this starts.

readSecretFiles();
const config = loadConfig(process.env);
startAgents();
const db = postgres(config.DATABASE_URL);
const hasModel = config.ANTHROPIC_API_KEY !== undefined;
if (!hasModel) console.log("No ANTHROPIC_API_KEY: reviews wait in the queue until one is set");

const loop = createLoop({
  db,
  handlers: handlersFor(config, db),
  hasModel,
  concurrency: config.WORKER_CONCURRENCY,
  onCheckIn: markAlive,
});
loop.start();
console.log(
  `Engine ${loop.worker} running, up to ${String(config.WORKER_CONCURRENCY)} jobs at once`,
);

// Docker stops the container with SIGTERM: take nothing new, let the work finish, and hand back
// what doesn't make it in time.
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  console.log("Engine stopping");
  void loop
    .close(config.WORKER_GRACE_SECONDS * 1000)
    .then(() => db.close())
    .finally(() => process.exit(0));
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
