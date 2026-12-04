import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate, postgres } from "./db.js";
import { seedDemo } from "./seed.js";

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);

// Bring the schema up to date before serving anything; seed the demo data where asked.
const applied = await migrate(db);
if (applied.length > 0) console.log(`Migrations applied: ${applied.join(", ")}`);
if (config.SEED_DEMO) await seedDemo(db);

const app = createApp(config, db);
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
