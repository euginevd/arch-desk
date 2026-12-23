import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { WORK } from "./audiences.ts";
import type { Config } from "./config.ts";
import { sealerFrom } from "./crypto.ts";
import type { Db } from "./db.ts";
import { type FileStore, folderStore } from "./files.ts";
import { type GitHub, githubFrom, publicGitHub } from "./github.ts";
import { engineStatus } from "./jobs.ts";
import { preparer } from "./prepare.ts";
import { reviews } from "./reviews.ts";
import { rules } from "./rules.ts";
import type { Runner } from "./runner.ts";
import { systems } from "./systems.ts";
import { type WorkDeps, workRoutes } from "./work-routes.ts";

/** What the routes need to do their work. */
export function workDeps(
  config: Config,
  db: Db,
  runner: Runner | null = null,
  github: GitHub | null = githubFrom(config),
  files: FileStore = folderStore(config.FILES_DIR),
): WorkDeps {
  const sealer = sealerFrom(config);
  return {
    db,
    files,
    rules: {
      rules: rules(db),
      github,
      publicGitHub: publicGitHub({ apiUrl: config.GITHUB_API_URL }),
    },
    goLive: {
      reviewData: reviews(db),
      systems: systems(db),
      sealer,
      github,
      runner,
      noEngine: async () => {
        if (runner) return null;
        const engine = await engineStatus(db);
        if (engine.hasModel) return null;
        return engine.running
          ? "Reviews can't run yet: the review engine has no model key."
          : "Reviews can't run yet: the review engine isn't running.";
      },
      prepare: preparer({ systems: systems(db), sealer, github }),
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
  app.use("*", secureHeaders());
  // A state-changing request must come from the web app's own origin.
  app.use("/api/*", csrf({ origin: config.WEB_ORIGINS }));
  // Nothing the API returns is cached: it's all about one signed-in person.
  app.use("/api/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/health", async (c) => {
    try {
      await db.query("SELECT 1");
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false, error: "The database isn't answering." }, 503);
    }
  });
  app.route(WORK.prefix, workRoutes(config, workDeps(config, db, runner, github, files)).routes);
  app.notFound((c) => c.json({ error: "Not found." }, 404));
  app.onError((error, c) => {
    // A refusal the middleware raised (such as a cross-site post) keeps its own status.
    if (error instanceof HTTPException) return error.getResponse();
    console.error("Request failed", error);
    return c.json({ error: "Something went wrong." }, 500);
  });
  return app;
}
