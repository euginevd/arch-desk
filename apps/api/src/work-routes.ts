import { DESIGN_LIMITS, Unreadable } from "@arch-desk/checks";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { testAccounts } from "./accounts.ts";
import { WORK } from "./audiences.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { decisionRoutes } from "./decision-routes.ts";
import { designRoutes } from "./design-routes.ts";
import { DesignRefused } from "./designs.ts";
import type { FileStore } from "./files.ts";
import { NoSuchRef, NotInstalled, TooManyCalls } from "./github.ts";
import { home } from "./home.ts";
import { type Action, can, type Worker } from "./roles.ts";
import { BadBody, check, json, refusalStatus, Words } from "./route-tools.ts";
import { rulesRoutes } from "./rules-routes.ts";
import type { RulesDeps } from "./rules.ts";
import { readSessionClaims, signSession } from "./session.ts";
import { findWorker } from "./workers.ts";

export { SIGN_FRESH_SECONDS } from "./route-tools.ts";

// What the web app asks for, for every role. Each route names one action, and the gate checks the
// person's roles for it on every request. A route can't be added without one.

interface Env {
  /** signedInAt: when this session began, in Unix seconds. Signing needs a recent one. */
  Variables: { worker: Worker; signedInAt: number };
}
export type WorkContext = Context<Env>;
type Method = "GET" | "POST" | "PUT";
export type On = (
  method: Method,
  path: string,
  action: Action,
  work: (c: WorkContext) => Response | Promise<Response>,
) => void;

export interface WorkDeps {
  db: Db;
  files: FileStore;
  rules: RulesDeps;
}

/** The routes, and a list of what each one needs, for the test that tries every role. */
export function workRoutes(config: Config, deps: WorkDeps) {
  const routes = new Hono<Env>();
  const listed: { method: Method; path: string; action: Action }[] = [];

  const cookie = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: "Strict" as const,
    path: WORK.prefix,
    maxAge: WORK.ttl,
  };

  // The demo's sign-in: pick a role. The server won't start with it on outside a local install.
  if (config.LOCAL_SIGN_IN) {
    routes.get("/test-accounts", async (c) => {
      const people = await Promise.all(
        testAccounts(WORK).map(async ({ key, label, personId }) => {
          const worker = await findWorker(deps.db, personId);
          return worker ? [{ key, label, name: worker.name }] : [];
        }),
      );
      return c.json(people.flat());
    });
    routes.post("/test-sign-in", async (c) => {
      const { account } = check(z.object({ account: Words(64) }), await json(c));
      const personId = testAccounts(WORK).find((each) => each.key === account)?.personId;
      const worker = personId ? await findWorker(deps.db, personId) : null;
      if (!worker) return c.json({ error: "That demo account doesn't exist." }, 404);
      setCookie(c, WORK.cookie, await signSession(worker.id, WORK, config), cookie);
      return c.json(me(worker));
    });
  }
  routes.post("/sign-out", (c) => {
    deleteCookie(c, WORK.cookie, { path: WORK.prefix, secure: config.COOKIE_SECURE });
    return c.body(null, 204);
  });

  // Everything below needs a session that names someone who still has a role.
  routes.use("/*", async (c, next) => {
    const session = await readSessionClaims(getCookie(c as WorkContext, WORK.cookie), WORK, config);
    const worker = session ? await findWorker(deps.db, session.personId) : null;
    if (!session || !worker) return c.json({ error: "Sign in to continue." }, 401);
    c.set("worker", worker);
    c.set("signedInAt", session.signedInAt);
    return next();
  });
  routes.get("/me", (c) => c.json(me(c.get("worker"))));

  const on: On = (method, path, action, work) => {
    listed.push({ method, path, action });
    routes.on(method, path, async (c) =>
      can(c.get("worker").roles, action)
        ? work(c)
        : c.json({ error: "Your role can't do this." }, 403),
    );
  };

  // Files go to /designs. Everything else is a few words.
  const limit = (maxSize: number, error: string) =>
    bodyLimit({ maxSize, onError: (c) => c.json({ error }, 413) });
  const files = limit(DESIGN_LIMITS.bytes, "That's too big. Send 10 MB at most.");
  const words = limit(1024 * 1024, "That's too long.");
  routes.use("/designs", files);
  routes.use("/designs/*", files);
  for (const path of ["/reviews/*", "/decisions/*", "/exceptions/*"]) routes.use(path, words);

  const homeFor = home(deps.db);
  on("GET", "/home", "home.read", async (c) => c.json(await homeFor(c.get("worker"))));

  designRoutes(on, deps);
  decisionRoutes(on, deps);

  on("GET", "/audit", "audit.read", async (c) => {
    const { rows } = await deps.db.query<{ at: Date }>(
      `SELECT l.id::int, l.at, p.name AS by, l.action, l.detail
         FROM audit_log l LEFT JOIN people p ON p.id = l.actor_id
        WHERE l.org_id = $1 ORDER BY l.id DESC LIMIT 200`,
      [c.get("worker").orgId],
    );
    return c.json(rows);
  });

  rulesRoutes(on, deps.rules);

  routes.onError((error, c) => {
    if (error instanceof BadBody || error instanceof Unreadable) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof DesignRefused) {
      return c.json({ error: error.message, reason: error.reason }, refusalStatus(error.reason));
    }
    if (error instanceof NotInstalled) {
      const installUrl = deps.rules.github?.installUrl;
      const message =
        "arch-desk can't open that repo. If it's private, install the GitHub App on it.";
      return c.json({ error: message, installUrl }, 409);
    }
    if (error instanceof NoSuchRef) return c.json({ error: "That repo has no such branch." }, 409);
    if (error instanceof TooManyCalls) {
      return c.json({ error: "GitHub isn't taking more calls for now. Try later." }, 503);
    }
    // Everything else is the app's to log and answer.
    throw error;
  });

  return { routes, listed };
}

const me = ({ name, email, orgName, roles, teams }: Worker) => ({
  name,
  email,
  workspace: orgName,
  roles,
  teams,
});
