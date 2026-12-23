import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate, postgres } from "./db.ts";
import { githubFrom } from "./github.ts";
import { seedDemo } from "./seed.ts";

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);

// Bring the schema up to date before serving anything; seed the demo data where asked.
const applied = await migrate(db);
if (applied.length > 0) console.log(`Migrations applied: ${applied.join(", ")}`);
if (config.SEED_DEMO) await seedDemo(db);

const github = githubFrom(config);
if (!github) console.log("No GitHub App set: repositories can't be connected until one is");
if (!config.ENDPOINT_KEY)
  console.log("No ENDPOINT_KEY: test endpoints can't be added until one is set");

// Reviews run in the engine's own container (apps/worker). This only puts them in its queue.
const app = createApp(config, db, null, github);
const server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" }, ({ port }) => {
  const extras = config.LOCAL_SIGN_IN ? " (demo accounts on)" : "";
  console.log(`ArcVault desk API on port ${String(port)}${extras}`);
});

// Docker stops the container with SIGTERM: finish, then close the pool.
process.on("SIGTERM", () => {
  server.close(() => {
    void db.close().then(() => process.exit(0));
  });
});
