import { createHash, randomBytes } from "node:crypto";
import type { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { WORK } from "./audiences.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { log } from "./log.ts";
import { CLOCK_SKEW_SECONDS, type Provider, ProviderProblem, type WorkIdentity } from "./oidc.ts";
import { passkeyData } from "./passkeys.ts";
import { people, PeopleRefused } from "./people.ts";
import { type Role, ROLES, type Worker } from "./roles.ts";
import { SIGN_IN_PROBLEMS, type SignInProblem } from "./sign-in-problems.ts";
import { logRefusal, logSignIn } from "./sign-ins.ts";
import { json, type On, type WorkContext, type WorkEnv } from "./work.ts";
import { findWorker } from "./workers.ts";

// Signing in with a work login (docs/single-sign-on.md). The browser goes to the organisation's
// provider and comes back with a code. The code is swapped for a token on the server, and only what
// that token says counts. The person's roles come from it every time.

/** How long someone has at the provider: long enough for a second factor. */
const ATTEMPT_SECONDS = 10 * 60;
/** Ties an attempt to the browser that began it. It says nothing about who anyone is. */
const BROWSER_COOKIE = "ad_sso";
const SECRET = /^[A-Za-z0-9_-]{43}$/;

const secret = () => randomBytes(32).toString("base64url");
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const now = () => Math.floor(Date.now() / 1000);

interface Attempt {
  nonce: string;
  verifier: string;
  /** Who has to come back, when it's to sign in again. */
  personId: string | null;
  enrolmentId: string | null;
  /** Unix seconds. */
  startedAt: number;
}

interface WorkLoginDeps {
  db: Db;
  config: Config;
  provider: Provider | null;
}

const DOWN = "Your organisation's sign-in isn't answering. Try again soon, or use a passkey.";
const OFF = "Single sign-on isn't set up here.";

/** Begins a trip to the provider, and answers with where to send the browser. */
async function begin(
  c: WorkContext,
  { db, config, provider }: WorkLoginDeps,
  why: { again?: Worker; enrolmentId?: string; choose?: boolean },
) {
  if (!provider) return c.json({ error: OFF }, 404);
  const { again, enrolmentId, choose } = why;
  // The first letter only says which page shows a problem when the attempt itself is gone.
  const state = `${again ? "a" : "s"}${secret()}`;
  const nonce = secret();
  const verifier = secret();
  let username: string | null = null;
  if (again) {
    const { rows } = await db.query<{ username: string | null }>(
      "SELECT username FROM work_logins WHERE person_id = $1",
      [again.id],
    );
    username = rows[0]?.username ?? null;
  }
  let url: string;
  try {
    url = await provider.signInUrl({
      state,
      nonce,
      verifier,
      again: again && { username, context: config.SSO_SIGN_CONTEXT },
      choose,
    });
  } catch (error) {
    if (!(error instanceof ProviderProblem)) throw error;
    log("sign-in-provider-problem", { level: "error", says: error.message });
    const setUp = "Single sign-on isn't set up right. Tell your admin, or use a passkey.";
    return c.json({ error: error.why === "setup" ? setUp : DOWN }, 503);
  }
  // Two tabs share the cookie, so one doesn't break the other.
  const has = getCookie(c, BROWSER_COOKIE);
  const browser = has && SECRET.test(has) ? has : secret();
  setCookie(c, BROWSER_COOKIE, browser, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    // The provider sends the browser back with a link from its own site, and Strict would hold this
    // back. The session's cookie stays Strict: it's set on the way back, and never needed there.
    sameSite: "Lax",
    path: `${WORK.prefix}/sso`,
    maxAge: ATTEMPT_SECONDS,
  });
  await db.query("DELETE FROM sso_attempts WHERE expires_at < now()");
  await db.query(
    `INSERT INTO sso_attempts (state_hash, browser_hash, nonce, code_verifier, person_id,
                               enrolment_id, started_at, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, to_timestamp($7), now() + make_interval(secs => $8))`,
    [
      sha(state),
      sha(browser),
      nonce,
      verifier,
      again?.id ?? null,
      enrolmentId ?? null,
      now(),
      ATTEMPT_SECONDS,
    ],
  );
  return c.json({ url });
}

/** Takes an attempt: it works once, before it expires, and in the browser that began it. */
async function take(db: Db, state: string, browser: string): Promise<Attempt | null> {
  const { rows } = await db.query<{
    nonce: string;
    code_verifier: string;
    person_id: string | null;
    enrolment_id: string | null;
    started_at: Date;
  }>(
    `DELETE FROM sso_attempts
      WHERE state_hash = $1 AND browser_hash = $2 AND expires_at > now()
      RETURNING nonce, code_verifier, person_id, enrolment_id, started_at`,
    [sha(state), sha(browser)],
  );
  const row = rows[0];
  return row
    ? {
        nonce: row.nonce,
        verifier: row.code_verifier,
        personId: row.person_id,
        enrolmentId: row.enrolment_id,
        startedAt: Math.floor(new Date(row.started_at).getTime() / 1000),
      }
    : null;
}

/** When they proved who they are, as far as the token shows. 0 is never recent enough to sign. */
const provedAt = ({ authTime }: WorkIdentity) =>
  authTime === null || authTime > now() + CLOCK_SKEW_SECONDS ? 0 : Math.min(authTime, now());

/** Only the roles we know. Anything else the provider sends is for another app, or a typing slip. */
const known = (roles: readonly string[]): Role[] => ROLES.filter((role) => roles.includes(role));

interface Options extends WorkLoginDeps {
  routes: Hono<WorkEnv>;
  /** Sets the session cookie for a person who just came back from the provider. */
  signIn: (
    c: WorkContext,
    worker: Worker,
    provedAt: number,
    context: string | undefined,
  ) => Promise<void>;
  signOut: (c: WorkContext) => Promise<void>;
}

/** The routes that come before the gate. */
export function publicWorkLoginRoutes(options: Options) {
  const { routes, db, config, provider, signIn, signOut } = options;
  const context = config.SSO_SIGN_CONTEXT;
  const everyone = people(db);

  routes.get("/sign-in-options", (c) => c.json({ workLogin: provider !== null }));

  // With a one-time link's token, this ties the person it's for to their work login.
  routes.post("/sso/start", async (c) => {
    const body = z
      .object({ token: z.string().min(20).max(100).optional(), choose: z.boolean().default(false) })
      .safeParse((await json(c)) ?? {});
    if (!body.success) return c.json({ error: "Send the link's token, or nothing." }, 400);
    const { token, choose } = body.data;
    if (!token) return begin(c, options, { choose });
    const enrolment = await passkeyData(db).enrolment(token);
    if (!enrolment || !(await findWorker(db, enrolment.personId))) {
      return c.json({ error: "This link has expired or has been used. Ask for a new one." }, 404);
    }
    return begin(c, options, { enrolmentId: enrolment.id, choose });
  });

  routes.get("/sso/callback", async (c) => {
    const state = c.req.query("state") ?? "";
    // The way back is always one of our own pages, by name. Nothing in the address decides it.
    const again = state.startsWith("a");
    const to = (problem?: SignInProblem) =>
      again
        ? c.redirect(`/sign-in#/signed-in-again/${problem ?? "ok"}`)
        : c.redirect(problem ? `/sign-in#/sign-in/${problem}` : "/sign-in#/signed-in");
    if (!provider) return to("start-again");

    const attempt = await take(db, state, getCookie(c, BROWSER_COOKIE) ?? "");
    // Lost, late, used before, or begun by someone else's browser. It's nobody's sign-in, so it
    // isn't logged as one: anybody can open this address.
    if (!attempt) return to("start-again");

    const orgs = await db.query<{ id: string }>("SELECT id FROM organisations ORDER BY id LIMIT 1");
    const orgId = orgs.rows[0]?.id ?? null;
    let identity: WorkIdentity | null = null;
    const refuse = async (why: SignInProblem, personId: string | null = null) => {
      // The id is the provider's own, so an administrator can find the account there.
      const login = identity ? { login: identity.subject } : {};
      await logRefusal(db, { orgId, personId, method: "work-login" }, why, login);
      return to(why);
    };

    const named = c.req.query("iss");
    if (named !== undefined && named !== provider.issuer) return refuse("not-accepted");
    const error = c.req.query("error");
    if (error === "access_denied") return to("cancelled");
    if (error !== undefined) {
      const code = /^[a-z_]{1,40}$/.exec(error)?.[0] ?? "an error it can't name";
      log("sign-in-provider-problem", { level: "error", says: `It answered with ${code}` });
      const busy = error === "server_error" || error === "temporarily_unavailable";
      return refuse(busy ? "provider-down" : "setup");
    }
    if (!orgId) return refuse("setup");

    try {
      const { nonce, verifier } = attempt;
      identity = await provider.redeem({ code: c.req.query("code") ?? "", nonce, verifier });
    } catch (caught) {
      if (!(caught instanceof ProviderProblem)) throw caught;
      log("sign-in-provider-problem", { level: "error", says: caught.message });
      return refuse(caught.why);
    }

    if (attempt.personId) {
      const { rows } = await db.query<{ person_id: string }>(
        "SELECT person_id FROM work_logins WHERE tenant = $1 AND subject = $2",
        [identity.tenant, identity.subject],
      );
      if (rows[0]?.person_id !== attempt.personId) return refuse("someone-else", attempt.personId);
      // Coming back isn't enough. The token has to say they proved who they are since we asked.
      if (provedAt(identity) < attempt.startedAt - CLOCK_SKEW_SECONDS) {
        return refuse("not-recent", attempt.personId);
      }
    }
    // The provider's own policy should have asked for this. If it didn't, they don't get in.
    if (!identity.multiFactor) {
      const says =
        identity.multiFactor === null
          ? "The token has no amr claim, so it can't show multi-factor authentication"
          : "The token shows a sign-in without multi-factor authentication";
      log("sign-in-provider-problem", { level: "error", says });
      return refuse("no-mfa", attempt.personId);
    }
    const met = context !== undefined && identity.contexts.includes(context);
    if (attempt.personId && context && !met) return refuse("not-strong", attempt.personId);

    let personId: string | null;
    try {
      const arrival = { ...identity, roles: known(identity.roles) };
      personId = await everyone.arrive(orgId, arrival, attempt.enrolmentId);
    } catch (caught) {
      if (!(caught instanceof PeopleRefused)) throw caught;
      const why = SIGN_IN_PROBLEMS.find((each) => each === caught.reason) ?? "not-accepted";
      return refuse(why);
    }
    const worker = personId ? await findWorker(db, personId) : null;
    if (!worker) {
      // If this browser was signed in as them, that ended with their last role.
      if (attempt.personId) await signOut(c);
      return refuse("no-role", attempt.personId);
    }
    const who = { orgId, personId, method: "work-login" } as const;
    await logSignIn(db, who, again ? { again: true } : {});
    await signIn(c, worker, provedAt(identity), met ? context : undefined);
    return to();
  });
}

/** Behind the gate: prove who you are at the provider again, before you sign something. */
export function signInAgainRoute(on: On, deps: WorkLoginDeps) {
  on("POST", "/sso/again", "own.sign-in", (c) => {
    const worker = c.get("worker");
    if (!worker.workLogin) return c.json({ error: "You sign in with a passkey." }, 409);
    return begin(c, deps, { again: worker });
  });
}
