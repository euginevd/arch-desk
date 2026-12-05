import { serve } from "@hono/node-server";
import { anthropicModel } from "@arcvault/review";
import { createApp, githubFrom, sealerFrom } from "./app.js";
import { loadConfig } from "./config.js";
import { migrate, postgres } from "./db.js";
import { reviews } from "./reviews.js";
import { preparer } from "./prepare.js";
import { createRunner } from "./runner.js";
import { seedDemo } from "./seed.js";
import { systems } from "./systems.js";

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

// Reviews run in the background, one at a time, outside the request that starts them.
const runner = config.ANTHROPIC_API_KEY
  ? createRunner({
      data: reviews(db),
      model: anthropicModel({
        apiKey: config.ANTHROPIC_API_KEY,
        workspaceId: config.ANTHROPIC_WORKSPACE_ID,
        model: config.REVIEW_MODEL,
      }),
      prepare: preparer({ systems: systems(db), sealer: sealerFrom(config), github }),
      budgets: { maxTokens: config.REVIEW_MAX_TOKENS },
    })
  : null;
if (runner) runner.start();
else console.log("No ANTHROPIC_API_KEY: reviews can't start until one is set");

const app = createApp(config, db, runner, github);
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
