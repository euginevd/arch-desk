import { postgres } from "@arch-desk/api/db";
import { log } from "@arch-desk/api/log";
import { createLoop } from "@arch-desk/api/loop";
import { loadConfig } from "./config.ts";
import { handlersFor } from "./handlers.ts";
import { markAlive } from "./health.ts";

// The review engine. It takes jobs from the queue in the database and runs them side by side. It
// serves nothing, and the server migrates the database before this starts.

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);
const hasModel = config.ANTHROPIC_API_KEY !== undefined;
if (!hasModel) {
  log("engine-no-model", { says: "No ANTHROPIC_API_KEY: reviews wait until one is set" });
}

const loop = createLoop({
  db,
  handlers: handlersFor(config, db),
  hasModel,
  concurrency: config.WORKER_CONCURRENCY,
  onCheckIn: markAlive,
});
loop.start();
log("engine-started", { worker: loop.worker, count: config.WORKER_CONCURRENCY });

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
