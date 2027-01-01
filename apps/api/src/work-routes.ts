import { DESIGN_LIMITS, Unreadable } from "@arch-desk/checks";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { TEST_ACCOUNTS } from "./accounts.ts";
import { agentsRoutes } from "./agents-routes.ts";
import { WORK } from "./audiences.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Provider } from "./oidc.ts";
import { SAVED_REVIEW_BYTES } from "./saved-reviews.ts";
import { savedReviewRoutes } from "./saved-review-routes.ts";
import { commentRoutes } from "./comment-routes.ts";
import { conversationRoutes } from "./conversation-routes.ts";
import { threatModelRoutes } from "./threat-model-routes.ts";
import { factoryRoutes } from "./factory-routes.ts";
import { decisionRoutes } from "./decision-routes.ts";
import { resetDemo, ResetRefused } from "./demo-reset.ts";
import { deskRoutes } from "./desk-routes.ts";
import { designRoutes } from "./design-routes.ts";
import { designWriter } from "./draft-writer.ts";
import { draftRoutes } from "./draft-routes.ts";
import { templateRoutes } from "./template-routes.ts";
import { modelName } from "./accuracy.ts";
import { DesignRefused } from "./designs.ts";
import type { FileStore } from "./files.ts";
import { NoSuchRef, NotInstalled, TooManyCalls } from "./github.ts";
import { type GoLiveDeps, goLiveRoutes } from "./go-live-routes.ts";
import { handleAlert } from "./alerts.ts";
import { gateRoutes } from "./gate.ts";
import { redTeamRoutes } from "./red-team.ts";
import { home } from "./home.ts";
import { failureOf, log, traceFromId, traceOf } from "./log.ts";
import { addressKey, callerAddress, LimitReached, spend } from "./limits.ts";
import { requestRoutes } from "./request-routes.ts";
import { featureFor, featureOf, onSubscription } from "./features.ts";
import { emailRoutes } from "./email-routes.ts";
import { featureRoutes } from "./feature-routes.ts";
import { modelsRoutes } from "./models-routes.ts";
import { mustMove, ownPasskeyRoutes, publicPasskeyRoutes } from "./passkeys.ts";
import { portfolioRoutes } from "./portfolio-routes.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import {
  type Action,
  allowed,
  ARCHITECTURE,
  can,
  type Role,
  ROLE_WORDS,
  type Worker,
} from "./roles.ts";
import { rulesRoutes, standardsRoutes } from "./rules-routes.ts";
import type { RulesDeps } from "./rules.ts";
import { UPLOAD_BYTES } from "./rules-upload.ts";
import { endSession, hasEnded, readSessionClaims, signSession } from "./session.ts";
import { securityRoutes } from "./security-routes.ts";
import { settingsLimit, settingsRoutes } from "./settings-routes.ts";
import {
  BadBody,
  check,
  json,
  type Method,
  type On,
  param,
  refusalStatus,
  type WorkContext,
  type WorkEnv,
  Words,
} from "./work.ts";
import { publicWorkLoginRoutes, signInAgainRoute } from "./work-logins.ts";
import { VERSION } from "./version.ts";
import { DEMO_ORG } from "./seed.ts";
import { findWorker } from "./workers.ts";

// What the web app asks for, for every role. Each route names one action, and the gate checks the
// person's roles for it on every request. A route can't be added without one.

export interface WorkDeps {
  db: Db;
  files: FileStore;
  terms: ProviderTerms;
  /** Whether a model writes for the people who submit designs, whatever answers the reviews. */
  writingHelp: (worker: Worker) => boolean;
  rules: RulesDeps;
  goLive: GoLiveDeps;
  /** The organisation's sign-in provider, or null when single sign-on isn't set up. */
  provider: Provider | null;
}

/** The routes, and a list of what each one needs, for the test that tries every role. */
export function workRoutes(config: Config, deps: WorkDeps) {
  const routes = new Hono<WorkEnv>();
  const listed: { method: Method; path: string; action: Action }[] = [];

  // Every body has a limit, on every route, signed in or not. Designs, and files saved from a coding
  // agent, can be bigger. A picture for a logo has a smaller one (settings-routes.ts).
  const limit = (maxSize: number, error: string): MiddlewareHandler<WorkEnv> =>
    bodyLimit({ maxSize, onError: (c) => c.json({ error }, 413) });
  const designFiles = limit(DESIGN_LIMITS.bytes, "That's too big. Send 10 MB at most.");
  const saved = limit(SAVED_REVIEW_BYTES, "That's too big for a saved review. The most is 5 MB.");
  const standards = limit(UPLOAD_BYTES, "That's too big. Send 10 MB at most.");
  const words = limit(1024 * 1024, "That's too long.");
  routes.use("/*", (c: Context<WorkEnv, string>, next) => {
    const path = c.req.path.slice(WORK.prefix.length);
    if (/^\/(designs|drafts)(\/|$)/.test(path)) return designFiles(c, next);
    if (/^\/saved-reviews(\/|$)/.test(path)) return saved(c, next);
    if (path === "/rules/upload") return standards(c, next);
    return words(c, next);
  });

  // Anyone can call these, so they're counted by where the call comes from.
  for (const path of ["/passkey/*", "/enrol/*", "/sso/*", "/test-sign-in"]) {
    routes.use(path, async (c: WorkContext, next) => {
      const from = callerAddress(c, config.TRUSTED_PROXIES);
      await spend(deps.db, "sign-ins", addressKey(from, config.SESSION_KEY));
      return next();
    });
  }

  const cookie = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: "Strict" as const,
    path: WORK.prefix,
    maxAge: WORK.ttl,
  };

  const signIn = async (c: WorkContext, worker: Worker, provedAt?: number, context?: string) => {
    const session = await signSession(worker.id, WORK, config, provedAt, context);
    setCookie(c, WORK.cookie, session, cookie);
  };
  // The cookie goes, and so does the session in it: a copy taken earlier stops working too.
  const signOut = async (c: WorkContext) => {
    await endSession(deps.db, getCookie(c, WORK.cookie), config);
    deleteCookie(c, WORK.cookie, { path: WORK.prefix, secure: config.COOKIE_SECURE });
  };

  /** The person, and whether arch-desk is ready for them. Reviews need published rules. */
  const about = async (worker: Worker) => ({
    ...me(worker, config),
    // Their passkey only takes them to their work login from the next sign-in.
    ...(deps.provider && (await mustMove(deps.db, worker)) ? { mustMove: true } : {}),
    setUp:
      !worker.features.includes("architecture-team") ||
      (await deps.rules.rules.published(worker.orgId)),
  });

  // The demo's sign-in: pick a role. The server won't start with it on in a real install (demo.ts).
  if (config.LOCAL_SIGN_IN) {
    // Only the people the server starts with, in their own organisation. Nobody else's account opens
    // this way, whatever is in the database.
    const starter = async (personId: string) => {
      const worker = await findWorker(deps.db, personId);
      return worker?.orgId === DEMO_ORG.id ? worker : null;
    };
    routes.get("/test-accounts", async (c) => {
      const people = await Promise.all(
        TEST_ACCOUNTS.map(async ({ key, personId, needs }) => {
          const worker = await starter(personId);
          return worker && (!needs || needs.some((each) => worker.features.includes(each)))
            ? [
                {
                  key,
                  job: jobOf(personId, worker.roles, config),
                  specialties: worker.specialties,
                  name: worker.name,
                  company: worker.orgName,
                },
              ]
            : [];
        }),
      );
      return c.json(people.flat());
    });
    routes.post("/test-sign-in", async (c) => {
      const { account } = check(z.object({ account: Words(64) }), await json(c));
      const personId = TEST_ACCOUNTS.find((each) => each.key === account)?.personId;
      const worker = personId ? await starter(personId) : null;
      if (!worker) return c.json({ error: "That account doesn't exist." }, 404);
      await signIn(c, worker);
      return c.json(await about(worker));
    });
  }
  const ssoOn = deps.provider !== null;
  publicPasskeyRoutes({ routes, config, db: deps.db, workLogin: ssoOn, signIn });
  const workLogin = { db: deps.db, config, provider: deps.provider };
  publicWorkLoginRoutes({ ...workLogin, routes, signIn, signOut });
  routes.post("/sign-out", async (c) => {
    await signOut(c);
    return c.body(null, 204);
  });

  // Everything below needs a session that names someone who still has a role.
  routes.use("/*", async (c: WorkContext, next) => {
    const token = getCookie(c, WORK.cookie);
    const claims = await readSessionClaims(token, WORK, config);
    const session = claims && !(await hasEnded(deps.db, token, claims)) ? claims : null;
    const worker = session ? await findWorker(deps.db, session.personId) : null;
    if (!session || !worker) return c.json({ error: "Sign in to continue." }, 401);
    c.set("worker", worker);
    // With a context set, a work login that hasn't met it is never recent enough to sign with.
    const needs = worker.workLogin ? config.SSO_SIGN_CONTEXT : undefined;
    c.set("signedInAt", needs && session.context !== needs ? 0 : session.signedInAt);
    return next();
  });
  routes.get("/me", async (c) => c.json(await about(c.get("worker"))));

  /** The feature this needs that's off, or null. With Architecture off, what's there can be read. */
  const offFor = ({ features }: Worker, method: Method, path: string, action: Action) => {
    const own = featureFor(method, path);
    if (own && !features.includes(own.id)) return own;
    return ARCHITECTURE.has(action) && !features.includes("architecture-team")
      ? featureOf("architecture-team")
      : null;
  };

  const on: On = (method, path, action, work) => {
    listed.push({ method, path, action });
    routes.on(method, path, async (c) => {
      const started = Date.now();
      const off = offFor(c.get("worker"), method, path, action);
      const response = can(c.get("worker").roles, action)
        ? off
          ? c.json(
              {
                error: `${off.name} is switched off.`,
                reason: off.id.endsWith("-team") ? "team-off" : "feature-off",
              },
              409,
            )
          : await work(c)
        : c.json({ error: "Your role can't do this." }, 403);
      if (method !== "GET") {
        const { status } = response;
        await logChange(c, { action, method, route: path, status, ms: Date.now() - started });
      }
      return response;
    });
  };

  /**
   * One line for each change someone asks for, from sending a design in to signing it. The route is
   * its pattern, and the design is looked up, so nothing the person typed is logged.
   */
  async function logChange(
    c: WorkContext,
    did: { action: Action; method: Method; route: string; status: number; ms: number },
  ) {
    const { orgId, id: person } = c.get("worker");
    const id = c.get("madeDesign") ?? c.req.param("id") ?? c.req.param("review");
    // The change is made by now, so a problem here never reaches the person.
    const found = id
      ? await traceOf(deps.db, orgId, id).catch((error: unknown) => {
          log("change-no-trace", failureOf(error));
          return null;
        })
      : null;
    const trace =
      found?.trace ?? (id && z.uuid().safeParse(id).success ? traceFromId(id) : undefined);
    const design = found ? { design: found.design } : {};
    log("change", { ...(trace ? { trace } : {}), ...design, org: orgId, person, ...did });
  }

  /** Whether rules in code answer the reviews, and the model that still writes in a draft then. */
  const answersFor = (worker: Worker) => {
    const practice = config.DEMO && config.PRACTICE_ANSWERS && !onSubscription(worker);
    const writing = practice && config.WRITING_HELP ? modelName(designWriter().model) : null;
    return { practice, writing };
  };
  on("GET", "/home", "home.read", async (c) => {
    const { practice, writing } = answersFor(c.get("worker"));
    return c.json(await home(deps.db, practice, writing)(c.get("worker")));
  });

  on("POST", "/alerts/:id/handled", "alerts.handle", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    return (await handleAlert(deps.db, orgId, param(c, "id"), byId))
      ? c.body(null, 204)
      : c.json({ error: "That alert has closed, or someone has handled it." }, 404);
  });

  const sending = designRoutes(on, deps);
  draftRoutes(on, deps, sending);
  templateRoutes(on, deps.db);
  conversationRoutes(on, deps);
  commentRoutes(on, deps);
  decisionRoutes(on, deps);
  savedReviewRoutes(on, deps);
  threatModelRoutes(on, deps);
  factoryRoutes(on, deps);
  deskRoutes(on, deps);

  ownPasskeyRoutes(on, deps.db);
  signInAgainRoute(on, workLogin);
  routes.use("/settings/*", settingsLimit);
  settingsRoutes(on, deps.db, ssoOn);
  // Only a demo has this route. It takes the whole install back to its first day.
  if (config.DEMO) {
    on("POST", "/settings/demo/reset", "workspace.manage", async (c) => {
      check(z.strictObject({ confirm: z.literal("reset") }), await json(c));
      try {
        await resetDemo(config, deps.db, deps.files, c.get("worker"));
      } catch (error) {
        if (error instanceof ResetRefused) return c.json({ error: error.message }, 409);
        throw error;
      }
      log("demo-reset");
      return c.body(null, 204);
    });
  }
  emailRoutes(on, deps.db, config);
  // Its page can go too, from the settings file.
  if (config.FEATURES_PAGE) featureRoutes(on, deps.db, config);
  securityRoutes(on, config, { ...deps, answersFor });
  gateRoutes(on, deps.db);
  redTeamRoutes(on, deps.db);
  goLiveRoutes(on, deps.goLive);
  requestRoutes(on, deps);
  portfolioRoutes(on, deps);
  rulesRoutes(on, deps.rules, sending.startWaiting);
  standardsRoutes(on, deps.db, deps.rules);
  agentsRoutes(on, { db: deps.db, goLiveModel: deps.goLive.model });
  modelsRoutes(on, { ...deps, answersFor, planReady: config.DEMO && config.PLAN_READY });

  routes.onError(async (error, c) => {
    if (error instanceof BadBody || error instanceof Unreadable) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof LimitReached) {
      c.header("Retry-After", String(error.retryAfter));
      return c.json({ error: error.message, reason: "limit" }, 429);
    }
    if (error instanceof DesignRefused) {
      return c.json({ error: error.message, reason: error.reason }, refusalStatus(error.reason));
    }
    if (error instanceof NotInstalled) {
      const worker = c.get("worker") as Worker | undefined;
      const installUrl = worker && (await deps.rules.github(worker.orgId))?.installUrl;
      const message =
        "arch-desk can't open that repo. Check its name, or ask an admin to connect it.";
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

const rolesOf = (roles: readonly Role[]) => roles.map((role) => ROLE_WORDS[role].name).join(", ");

/** What someone does here, for under their name. It's only words: their roles decide what they can do. */
const jobOf = (id: string, roles: readonly Role[], config: Config) =>
  (config.LOCAL_SIGN_IN && TEST_ACCOUNTS.find((each) => each.personId === id)?.label) ||
  rolesOf(roles);

/** What the web app knows about the person. `can` decides what it shows, and never what's allowed. */
const me = (
  {
    id,
    name,
    email,
    orgName,
    roles,
    teams,
    features,
    logo,
    named,
    workLogin,
    emails,
    specialties,
  }: Worker,
  config: Config,
) => ({
  name,
  email,
  workspace: orgName,
  job: jobOf(id, roles, config),
  named,
  logo: logo && `${WORK.prefix}/workspace/logo?v=${logo.slice(0, 12)}`,
  roles,
  /** What they specialise in as a reviewer, such as security. */
  specialties,
  teams,
  features,
  can: allowed(roles),
  /** They want emails about designs. */
  emails,
  /** How they sign in, so "sign in again" offers the right one. */
  workLogin,
  /** Anyone can sign in as anyone here, so every page says it's a demo. */
  demo: config.LOCAL_SIGN_IN,
  /** An admin can switch features on and off in the app. */
  featuresPage: config.FEATURES_PAGE,
  /** An admin can take this demo back to its first day. */
  resets: config.DEMO,
  /** The release this server runs. */
  version: VERSION,
});
