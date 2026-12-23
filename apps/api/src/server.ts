import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate, postgres } from "./db.ts";
import { startDemo } from "./demo.ts";
import { folderStore } from "./files.ts";
import { githubFrom } from "./github.ts";
import { log } from "./log.ts";
import { startWatch } from "./watch.ts";

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);

// Bring the schema up to date before serving anything.
const applied = await migrate(db);
if (applied.length > 0) log("database-migrated", { says: applied.join(", ") });
// This stops the server when the demo is on and the data is real.
await startDemo(config, db, folderStore(config.FILES_DIR));

const github = githubFrom(config);
if (!github) {
  log("server-no-github-app", { says: "Private repositories can't be connected until one is set" });
}
if (!config.ENDPOINT_KEY) {
  log("server-no-endpoint-key", { says: "Test endpoints can't be added until one is set" });
}

// Reviews run in the engine's own container (apps/worker). This only puts them in its queue.
const app = createApp(config, db, null, github);
const server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" }, ({ port }) => {
  log("server-started", {
    port,
    ...(config.LOCAL_SIGN_IN ? { says: "Demo accounts are on" } : {}),
  });
});
const stopWatch = startWatch(db, log);

// Docker stops the container with SIGTERM: finish, then close the pool.
process.on("SIGTERM", () => {
  server.close(() => {
    void stopWatch()
      .then(() => db.close())
      .then(() => process.exit(0));
  });
});
