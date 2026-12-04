import { serve } from "@hono/node-server";
import { anthropicModel } from "@arcvault/review";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate, postgres } from "./db.js";
import { reviews } from "./reviews.js";
import { createRunner } from "./runner.js";
import { seedDemo } from "./seed.js";

const config = loadConfig(process.env);
const db = postgres(config.DATABASE_URL);

// Bring the schema up to date before serving anything; seed the demo data where asked.
const applied = await migrate(db);
if (applied.length > 0) console.log(`Migrations applied: ${applied.join(", ")}`);
if (config.SEED_DEMO) await seedDemo(db);

// Reviews run in the background, one at a time, outside the request that starts them.
const runner = config.ANTHROPIC_API_KEY
  ? createRunner({
      data: reviews(db),
      model: anthropicModel({
        apiKey: config.ANTHROPIC_API_KEY,
        workspaceId: config.ANTHROPIC_WORKSPACE_ID,
        model: config.REVIEW_MODEL,
      }),
      origins: config.HEALTH_ASSIST_URL ? { "health-assist-local": config.HEALTH_ASSIST_URL } : {},
      budgets: { maxTokens: config.REVIEW_MAX_TOKENS },
    })
  : null;
if (runner) runner.start();
else console.log("No ANTHROPIC_API_KEY: reviews can't start until one is set");

const app = createApp(config, db, runner);
const server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" }, ({ port }) => {
  const extras = config.LOCAL_SIGN_IN ? " (demo accounts on)" : "";
  console.log(`ArcVault desk API on port ${String(port)}${extras}`);
});

// Docker stops the container with SIGTERM: finish, then close the pool.
process.on("SIGTERM", () => {
  server.close(() => {
    void (runner?.close() ?? Promise.resolve()).then(() => db.close()).then(() => process.exit(0));
  });
});
