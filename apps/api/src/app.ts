import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { routePath } from "hono/route";
import { secureHeaders } from "hono/secure-headers";
import { WORK } from "./audiences.ts";
import { type Config, writesWithModel } from "./config.ts";
import { sealerFrom } from "./crypto.ts";
import type { Db } from "./db.ts";
import { type FileStore, folderStore } from "./files.ts";
import { failureOf, log } from "./log.ts";
import { todaysWords } from "./old-words.ts";
import { metrics } from "./metrics.ts";
import { type GitHub, gitHubWeb, publicGitHub } from "./github.ts";
import { connectGitHub, type GitHubFor, githubApps } from "./github-app.ts";
import { engineStatus, noEngine } from "./jobs.ts";
import { providerFrom } from "./oidc.ts";
import { preparer } from "./prepare.ts";
import { reviews } from "./reviews.ts";
import { rules } from "./rules.ts";
import type { Runner } from "./runner.ts";
import { systems } from "./systems.ts";
import { providerTerms } from "./provider-terms.ts";
import { reachFrom } from "./reach.ts";
import { vaultFrom } from "./vault.ts";
import { VERSION } from "./version.ts";
import { type WorkDeps, workRoutes } from "./work-routes.ts";

/** What the routes need to do their work. */
export function workDeps(
  config: Config,
  db: Db,
  runner: Runner | null = null,
  /** A test's own app. Else each organisation's, from the database. */
  fixed: GitHub | null = null,
  files: FileStore = folderStore(config.FILES_DIR, vaultFrom(config)),
): WorkDeps {
  const sealer = sealerFrom(config);
  const apiUrl = config.GITHUB_API_URL;
  const github: GitHubFor = fixed
    ? () => Promise.resolve(fixed)
    : githubApps(db, { sealer, apiUrl }).app;
  const reach = reachFrom(config);
  // Anyone can sign in to a demo or a test, and every design in it is made up.
  const terms = providerTerms(db, { needed: !config.LOCAL_SIGN_IN });
  return {
    db,
    files,
    provider: providerFrom(config),
    terms,
    writingHelp: writesWithModel(config),
    rules: {
      rules: rules(db),
      github,
      connectGitHub: connectGitHub(db, { sealer, apiUrl, secret: config.SESSION_KEY }),
      publicGitHub: publicGitHub({ apiUrl }),
      webUrl: gitHubWeb(apiUrl),
      sample: config.SAMPLE_RULES_REPO,
    },
    goLive: {
      db,
      reviewData: reviews(db),
      systems: systems(db),
      sealer,
      github,
      reach,
      runner,
      noEngine: async (orgId) => (runner ? null : await noEngine(db)) ?? (await terms.stop(orgId)),
      prepare: preparer({ systems: systems(db), sealer, github, reach }),
      model: config.REVIEW_MODEL,
    },
  };
}

export function createApp(
  config: Config,
  db: Db,
  runner?: Runner | null,
  github?: GitHub | null,
  files?: FileStore,
): Hono {
  const app = new Hono();
  // Nothing here is a page (those are in pages.ts), so nothing in an answer may load or run.
  app.use(
    "*",
    secureHeaders({
      strictTransportSecurity: "max-age=31536000",
      xFrameOptions: "DENY",
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    }),
  );
  // A state-changing request must come from the web app's own origin.
  app.use("/api/*", csrf({ origin: config.WEB_ORIGINS }));
  // The check above only covers what a form can send. This one covers the rest, such as a delete. A
  // call with no Origin isn't from a browser, so there's no signed-in person's cookie to borrow.
  app.use("/api/*", async (c, next) => {
    const origin = c.req.header("Origin");
    const changes = !["GET", "HEAD", "OPTIONS"].includes(c.req.method);
    if (changes && origin && !config.WEB_ORIGINS.includes(origin)) {
      return c.json({ error: "That request came from another site." }, 403);
    }
    await next();
  });
  if (config.DEMO || config.SEED_DEMO) app.use("/api/*", todaysWords);
  // Nothing the API returns is cached: it's all about one signed-in person.
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/health", async (c) => {
    try {
      await db.query("SELECT 1");
      return c.json({ ok: true, version: VERSION });
    } catch {
      return c.json({ ok: false, error: "The database isn't answering." }, 503);
    }
  });
  // Whether it can take work now. The server is still useful with no engine: people can read and
  // sign. So only the database makes it not ready, and the answer says how the engine is.
  app.get("/api/ready", async (c) => {
    try {
      const { running, hasModel } = await engineStatus(db);
      const engine = hasModel ? "running" : running ? "no-model" : "not-running";
      return c.json({ ok: true, database: "answering", engine });
    } catch {
      return c.json({ ok: false, database: "not-answering", engine: "unknown" }, 503);
    }
  });
  metrics(app, config, db);
  app.route(WORK.prefix, workRoutes(config, workDeps(config, db, runner, github, files)).routes);
  app.notFound((c) => c.json({ error: "Not found." }, 404));
  app.onError((error, c) => {
    // A refusal the middleware raised (such as a cross-site post) keeps its own status.
    if (error instanceof HTTPException) return error.getResponse();
    // The pattern, not the address: an address can hold what someone typed. The error's own words can
    // hold a design, so the log gets what it was and where.
    log("request-failed", { method: c.req.method, route: routePath(c), ...failureOf(error) });
    return c.json({ error: "Something went wrong." }, 500);
  });
  return app;
}
