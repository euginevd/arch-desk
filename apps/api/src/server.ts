import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate, postgres } from "./db.ts";
import { databaseTls } from "./db-tls.ts";
import { startDemo } from "./demo.ts";
import { folderStore } from "./files.ts";
import { githubFrom } from "./github.ts";
import { everyDay } from "./retention.ts";
import { safeError } from "./safe-error.ts";
import { checkDataKey, vaultFrom } from "./vault.ts";

const config = loadConfig(process.env);
const vault = vaultFrom(config);
const files = folderStore(config.FILES_DIR, vault);
const db = postgres(config.DATABASE_URL, { vault, ssl: databaseTls(config) });

// Bring the schema up to date before serving anything.
const applied = await migrate(db);
if (applied.length > 0) console.log(`Migrations applied: ${applied.join(", ")}`);
// This stops the server when what's here was sealed with a key it doesn't have.
await checkDataKey(db, vault);
if (!vault) console.log("No DATA_KEY: designs and records are stored as they are, not sealed");
// This stops the server when the demo is on and the data is real.
await startDemo(config, db, files);

const github = githubFrom(config);
if (!github) console.log("No GitHub App set: repositories can't be connected until one is");
if (!config.ENDPOINT_KEY)
  console.log("No ENDPOINT_KEY: test endpoints can't be added until one is set");

// Reviews run in the engine's own container (apps/worker). This only puts them in its queue.
const app = createApp(config, db, null, github, files);
const server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" }, ({ port }) => {
  const extras = config.LOCAL_SIGN_IN ? " (demo accounts on)" : "";
  console.log(`ArcVault desk API on port ${String(port)}${extras}`);
});

// An error nobody caught stops the server, and Docker starts it again. Its own words can hold a
// design, so the log gets what it was and where.
process.on("uncaughtException", (error) => {
  console.error("The server stopped on an error", safeError(error));
  process.exit(1);
});

// Once a day: designs older than the organisation keeps them, and old counts.
const stopDaily = everyDay(db, files);

// Docker stops the container with SIGTERM: finish, then close the pool.
process.on("SIGTERM", () => {
  stopDaily();
  server.close(() => {
    void db.close().then(() => process.exit(0));
  });
});
