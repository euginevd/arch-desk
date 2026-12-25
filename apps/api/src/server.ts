import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { demoOn, loadConfig } from "./config.ts";
import { migrate, postgres } from "./db.ts";
import { databaseTls } from "./db-tls.ts";
import { startDemo } from "./demo.ts";
import { folderStore } from "./files.ts";
import { startAgents } from "./agent-versions.ts";
import { lockFeatures, ON_SUBSCRIPTION } from "./features.ts";
import { originOf } from "./email-routes.ts";
import { failureOf, log } from "./log.ts";
import { mailFrom } from "./mail.ts";
import { everyDay } from "./retention.ts";
import { pages } from "./pages.ts";
import { readSecretFiles } from "./secret-files.ts";
import { checkDataKey, vaultFrom } from "./vault.ts";
import { VERSION } from "./version.ts";
import { startWatch } from "./watch.ts";

const OLD_PAGE_PORT = 8081;

readSecretFiles();
const config = loadConfig(process.env);
startAgents();
const vault = vaultFrom(config);
const files = folderStore(config.FILES_DIR, vault);
const db = postgres(config.DATABASE_URL, { vault, ssl: databaseTls(config) });

// Bring the schema up to date before serving anything.
const applied = await migrate(db, demoOn(config));
if (applied.length > 0) log("database-migrated", { says: applied.join(", ") });
// This stops the server when what's here was sealed with a key it doesn't have.
await checkDataKey(db, vault);
if (!vault) {
  log("server-no-data-key", { says: "Designs and records are stored as they are, not sealed" });
}
// Only a demo can run on someone's own plan, whatever a database that was once a demo says.
await lockFeatures(db, {
  FEATURES_ON: config.FEATURES_ON,
  FEATURES_OFF: config.DEMO ? config.FEATURES_OFF : [...config.FEATURES_OFF, ON_SUBSCRIPTION],
});
// This stops the server when the demo is on and the data is real.
await startDemo(config, db, files);

if (!config.ENDPOINT_KEY) {
  log("server-no-endpoint-key", {
    says: "GitHub and test endpoints can't be connected until one is set",
  });
}

// Reviews run in the engine's own container (apps/worker). This only puts them in its queue.
const app = createApp(config, db, null, null, files);
const server = serve({ fetch: app.fetch, port: config.PORT, hostname: "0.0.0.0" }, ({ port }) => {
  log("server-started", {
    port,
    version: VERSION,
    ...(config.LOCAL_SIGN_IN ? { says: "Demo accounts are on" } : {}),
  });
});
if (config.PAGES_DIR) {
  serve({
    fetch: pages(app, config.PAGES_DIR).fetch,
    port: config.PAGES_PORT,
    hostname: "0.0.0.0",
  });
  // Where the All portals page used to be, on a port of its own. It sends people to this one.
  const here = `${config.WEB_ORIGINS[0] ?? ""}/`;
  serve({ fetch: () => Response.redirect(here, 302), port: OLD_PAGE_PORT, hostname: "0.0.0.0" });
}
const stopWatch = startWatch(db, log, { mail: mailFrom(config), origin: originOf(config) });

// An error nobody caught stops the server, and Docker starts it again. Its own words can hold a
// design, so the log gets what it was and where.
process.on("uncaughtException", (error) => {
  log("server-stopped", failureOf(error));
  process.exit(1);
});

// Once a day: designs older than the organisation keeps them, and old counts.
const stopDaily = everyDay(db, files);

// Docker stops the container with SIGTERM: finish, then close the pool.
process.on("SIGTERM", () => {
  stopDaily();
  server.close(() => {
    void stopWatch()
      .then(() => db.close())
      .then(() => process.exit(0));
  });
});
