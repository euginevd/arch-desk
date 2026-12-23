import { type Context, Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import {
  type AsiId,
  CATALOGUE_IDS,
  closeGap,
  assessControls,
  type ControlMapping,
  isAccessTest,
  MAESTRO_LAYERS,
  type MaestroLayer,
  OWASP_AGENTIC,
  METHOD,
  methodView,
  parseMap,
  TEST_IDS,
  testPlan,
  ThreatSchema,
  toCycloneDx,
  type PlannedThreat,
} from "@arch-desk/assurance";
import { z } from "zod";
import { type Person, testAccounts } from "./accounts.ts";
import { type Audience, AUDIENCES, WORK } from "./audiences.ts";
import { waitingFor } from "./budget.ts";
import { catalogueView, FEATURES } from "./catalogue.ts";
import type { Config } from "./config.ts";
import { type Sealer, sealerFrom } from "./crypto.ts";
import type { Db } from "./db.ts";
import { type FileStore, folderStore } from "./files.ts";
import { type GitHub, githubFrom, gitHubWeb, publicGitHub } from "./github.ts";
import { noEngine } from "./jobs.ts";
import { repo, type Repo } from "./repo.ts";
import {
  AlreadyRunning,
  GO_LIVE_REVIEW,
  type Review,
  type ReviewFinding,
  reviews,
  type Reviews,
} from "./reviews.ts";
import { buildPack, packTrace, sha256 } from "./pack.ts";
import { type Prepare, preparer } from "./prepare.ts";
import type { Runner } from "./runner.ts";
import { ownPasskeyRoutes, passkeyData, publicPasskeyRoutes } from "./passkeys.ts";
import { rules } from "./rules.ts";
import { readSessionClaims, signSession } from "./session.ts";
import {
  AddSystemSchema,
  connectRepo,
  profilesView,
  removeEndpoint,
  removeRepo,
  setEndpoint,
} from "./system-routes.ts";
import { type System, systems, type Systems } from "./systems.ts";
import { SIGN_FRESH_SECONDS, workRoutes } from "./work-routes.ts";

interface Env {
  /** signedInAt: when this session was issued, in Unix seconds. Signing off needs a recent one. */
  Variables: { person: Person; signedInAt: number };
}

const TestSignInSchema = z.object({ account: z.string().min(1).max(64) });

const StartReviewSchema = z.object({ system: z.string().min(1).max(100) });
const DecideThreatSchema = z.object({
  status: z.enum(["accepted", "dropped", "proposed"]),
  /** The threat as the architect edited it, if they did. Its id can't change. */
  threat: z.unknown().optional(),
  reason: z.string().trim().min(1).max(500).optional(),
});
const TriageSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("confirmed"),
    fix: z.string().trim().min(1).max(1000),
    owner: z.string().trim().min(1).max(120),
  }),
  z.object({ status: z.literal("false_positive"), reason: z.string().trim().min(1).max(500) }),
  z.object({
    status: z.literal("accepted_risk"),
    owner: z.string().trim().min(1).max(120),
    expiresOn: z.iso.date(),
    reason: z.string().trim().min(1).max(500),
  }),
  z.object({ status: z.literal("open") }),
]);
const RetestSchema = z.strictObject({ all: z.boolean().optional() });

const SignSchema = z.strictObject({
  result: z.enum(["go", "go-with-conditions", "no-go"]),
  reasons: z.string().trim().min(1).max(2000),
  conditions: z
    .array(
      z.strictObject({
        text: z.string().trim().min(1).max(500),
        owner: z.string().trim().min(1).max(120),
        dueOn: z.iso.date(),
      }),
    )
    .max(20)
    .default([]),
});

const TEAM_OFF = "Assurance Team is switched off for this organisation.";

const DecideProposalSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("approved") }),
  z.object({ status: z.literal("rejected"), reason: z.string().trim().min(1).max(500) }),
]);
const AcceptPlanSchema = z.object({ acceptRest: z.boolean().default(false) });
const CorrectMapSchema = z.object({ map: z.unknown(), reason: z.string().trim().min(1).max(500) });

const DeskAddSystemSchema = AddSystemSchema.extend({ org: z.string().min(1).max(60) });

/** How often the event stream looks for new events, and how long one connection stays open. */
const STREAM_POLL_MS = 500;
const STREAM_MAX_MS = 10 * 60_000;

const FlagChangeSchema = z.object({
  on: z.boolean(),
  reason: z.string().trim().min(3, "Say why, in a few words.").max(300),
});

/** What the web app gets about the signed-in person, and the organisations they can open. */
function me(person: Person) {
  return {
    name: person.name,
    email: person.email,
    architect: person.architect,
    memberships: person.memberships.map(({ orgId, orgName, role }) => ({
      org: { id: orgId, name: orgName },
      role,
    })),
  };
}

/**
 * The one gate in front of every signed-in route: a valid session for this audience, naming a
 * person who still exists and whom this audience admits. The web app hiding things is never
 * the control.
 */
export function gate(audience: Audience, config: Config, data: Repo): MiddlewareHandler<Env> {
  return async (c, next) => {
    const session = await readSessionClaims(getCookie(c, audience.cookie), audience, config);
    const person = session ? await data.person(session.personId) : null;
    if (!person) return c.json({ error: "Sign in to continue." }, 401);
    if (!audience.admits(person)) {
      return c.json({ error: "Your account can't open this." }, 403);
    }
    c.set("person", person);
    c.set("signedInAt", session?.signedInAt ?? 0);
    await next();
  };
}

interface Deps {
  db: Db;
  data: Repo;
  reviewData: Reviews;
  systems: Systems;
  /** null when the API has no ENDPOINT_KEY: endpoints can't be added. */
  sealer: Sealer | null;
  /** null when the API has no GitHub App: repositories can't be connected. */
  github: GitHub | null;
  /** An engine in this process, for tests. Null in production, where it has its own container. */
  runner: Runner | null;
  /** Why a review can't start now, or null when an engine with a model is running. */
  noEngine: () => Promise<string | null>;
  /** The review's sources, as the runner reads them: for applying an approved fix. */
  prepare: Prepare;
}

/**
 * Server-sent events: each saved event once, in order, then the stream ends when the review has.
 * A reconnect sends Last-Event-ID and carries on from there.
 */
function streamEvents(c: Context<Env>, reviewData: Reviews, review: Review) {
  const from = Number(c.req.header("Last-Event-ID") ?? c.req.query("after") ?? 0);
  let seq = Number.isInteger(from) && from > 0 ? from : 0;
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    const until = Date.now() + STREAM_MAX_MS;
    while (!stream.aborted && Date.now() < until) {
      const current = await reviewData.review(review.id);
      const events = await reviewData.events(review.id, seq);
      for (const event of events) {
        await stream.writeSSE({
          id: String(event.seq),
          event: event.kind,
          data: JSON.stringify({ at: event.at, agent: event.agent, ...(event.data as object) }),
        });
        seq = event.seq;
      }
      const ended = current && current.status !== "queued" && current.status !== "running";
      if (ended) {
        await stream.writeSSE({ event: "end", data: JSON.stringify({ status: current.status }) });
        return;
      }
      await stream.sleep(STREAM_POLL_MS);
    }
  });
}

/** A saved finding as the control assessment takes it. */
const controlFinding = (f: ReviewFinding) => ({
  id: f.id,
  test: f.test,
  title: f.title,
  status: f.status,
  owner: f.owner,
  expiresOn: f.expiresOn,
  retest: f.retest,
});

/** What the customer sees of the findings: confirmed ones and accepted risks, never the rest. */
const SHOWN_TO_CUSTOMER = new Set(["confirmed", "accepted_risk"]);

/**
 * The review with its events, the corrections to its map, its threats and its findings. The
 * customer sees only the findings the architect confirmed or accepted as a risk.
 */
async function reviewBody(reviewData: Reviews, review: Review, side: "desk" | "app" = "desk") {
  const findings = await reviewData.findings(review.id);
  const proposals = await reviewData.proposals(review.id);
  const mapping = (review.controls as { mappings?: ControlMapping[] } | null)?.mappings ?? [];
  const controls = assessControls(
    mapping,
    findings.map(controlFinding),
    proposals,
    review.target !== null && review.proposed !== null,
  );
  return {
    // Each mapped control, met or not, worked out from the evidence as it stands.
    controls,
    // The customer sees only what the architect approved: it goes to them as an action.
    proposals: side === "desk" ? proposals : proposals.filter((p) => p.status === "approved"),
    findings: side === "desk" ? findings : findings.filter((f) => SHOWN_TO_CUSTOMER.has(f.status)),
    review,
    events: await reviewData.events(review.id),
    mapEdits: await reviewData.mapEdits(review.id),
    threats: (await reviewData.threats(review.id)).map((t) => ({
      ...t,
      asiTitle: t.asi in OWASP_AGENTIC ? OWASP_AGENTIC[t.asi as AsiId] : null,
      layerName: t.maestro in MAESTRO_LAYERS ? MAESTRO_LAYERS[t.maestro as MaestroLayer] : null,
    })),
  };
}

/** The AI bill of materials, CycloneDX 1.6, built from the review's map as it stands. */
function aibom(c: Context<Env>, review: Review) {
  const checked = review.systemMap ? parseMap(review.systemMap) : null;
  if (!checked?.ok) return c.json({ error: "This review has no system map yet." }, 404);
  const bom = toCycloneDx(checked.map, {
    system: review.systemName ?? review.systemId,
    repo:
      review.repoFullName && review.commitSha
        ? { fullName: review.repoFullName, commit: review.commitSha }
        : null,
    timestamp: review.mapUpdatedAt ?? review.finishedAt ?? review.createdAt,
    serial: review.id,
    methodVersion: review.methodVersion,
  });
  c.header("Content-Type", "application/vnd.cyclonedx+json; version=1.6");
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-aibom.cdx.json"`);
  return c.body(JSON.stringify(bom, null, 2));
}

/** The pack exactly as issued, as a download. Its hash goes in a header too. */
async function packDownload(c: Context<Env>, reviewData: Reviews, review: Review) {
  const pack = await reviewData.pack(review.id);
  if (!pack) return c.json({ error: "This review isn't signed off yet, so it has no pack." }, 404);
  c.header("Content-Type", "text/html; charset=utf-8");
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-evidence-pack.html"`);
  c.header("X-Pack-SHA256", pack.sha256);
  return c.body(pack.html);
}

/** The raw trace issued with the pack. */
async function traceDownload(c: Context<Env>, reviewData: Reviews, review: Review) {
  const pack = await reviewData.pack(review.id);
  if (!pack) return c.json({ error: "This review isn't signed off yet, so it has no pack." }, 404);
  c.header("Content-Disposition", `attachment; filename="${review.systemId}-trace.json"`);
  c.header("X-Trace-SHA256", pack.traceSha256);
  return c.json(pack.trace);
}

function audienceRoutes(audience: Audience, config: Config, deps: Deps): Hono<Env> {
  const { data, reviewData, runner, noEngine } = deps;
  const routes = new Hono<Env>();

  const cookieOptions = {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: "Strict" as const,
    path: audience.prefix,
    maxAge: audience.ttl,
  };

  // Demo accounts: only registered when local sign-in is on, which config allows only locally.
  if (config.LOCAL_SIGN_IN) {
    routes.get("/test-accounts", async (c) => {
      const list = await Promise.all(
        testAccounts(audience).map(async ({ key, label, personId }) => {
          const person = await data.person(personId);
          return person
            ? [{ key, label, name: person.name, org: person.memberships[0]?.orgName ?? null }]
            : [];
        }),
      );
      return c.json(list.flat());
    });

    routes.post("/test-sign-in", async (c) => {
      const body = TestSignInSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Pick a demo account." }, 400);
      const account = testAccounts(audience).find((each) => each.key === body.data.account);
      const person = account ? await data.person(account.personId) : null;
      if (!person) return c.json({ error: "That demo account doesn't exist." }, 404);
      setCookie(c, audience.cookie, await signSession(person.id, audience, config), cookieOptions);
      return c.json(me(person));
    });
  }

  // The architect's real sign-in: a passkey. Customers get theirs later.
  const keys = passkeyData(deps.db);
  if (audience.id === "desk") {
    publicPasskeyRoutes({
      routes,
      audience,
      config,
      data,
      keys,
      signIn: async (c, person) => {
        setCookie(
          c,
          audience.cookie,
          await signSession(person.id, audience, config),
          cookieOptions,
        );
      },
    });
  }

  routes.post("/sign-out", (c) => {
    deleteCookie(c, audience.cookie, { path: audience.prefix, secure: config.COOKIE_SECURE });
    return c.body(null, 204);
  });

  routes.use("/*", gate(audience, config, data));
  if (audience.id === "desk") ownPasskeyRoutes({ routes, keys, freshSeconds: SIGN_FRESH_SECONDS });
  routes.get("/me", (c) => c.json(me(c.get("person"))));
  // What can be switched on, and the site package each module belongs to.
  routes.get("/modules", (c) => c.json(catalogueView()));

  // One organisation's switched-on features, for a member of it. Anyone else gets the same
  // answer whether the organisation exists or not, so ids can't be probed.
  if (audience.id === "app") {
    routes.get("/orgs/:org", async (c) => {
      const person = c.get("person");
      const membership = person.memberships.find((each) => each.orgId === c.req.param("org"));
      if (!membership) return c.json({ error: "You're not a member of that organisation." }, 403);
      return c.json({
        org: { id: membership.orgId, name: membership.orgName },
        role: membership.role,
        features: await data.features(membership.orgId),
      });
    });

    // Integrations: the organisation's AI systems and their sources. Members read; admins add
    // systems and connect sources. An endpoint added here waits for the architect's approval.
    const ownSystem = async (c: Context<Env>, adminOnly: boolean) => {
      const membership = c
        .get("person")
        .memberships.find((each) => each.orgId === c.req.param("org"));
      if (!membership) {
        return { error: c.json({ error: "You're not a member of that organisation." }, 403) };
      }
      if (adminOnly && membership.role !== "customer_admin") {
        return { error: c.json({ error: "Only an admin can change integrations." }, 403) };
      }
      const id = c.req.param("system");
      if (id === undefined) return { membership };
      const system = await deps.systems.get(id);
      if (system?.orgId !== membership.orgId) {
        return { error: c.json({ error: "No such system." }, 404) };
      }
      return { membership, system };
    };

    routes.get("/profiles", (c) => c.json(profilesView()));

    // The organisation's reviews, read only: the same timeline the architect watches. A review
    // of another organisation is no such review.
    const ownReview = async (
      c: Context<Env>,
    ): Promise<{ error: Response; review?: undefined } | { error?: undefined; review: Review }> => {
      const own = await ownSystem(c, false);
      if (own.error) return { error: own.error };
      const review = await reviewData.review(c.req.param("id") ?? "");
      if (review?.orgId !== own.membership.orgId) {
        return { error: c.json({ error: "No such review." }, 404) };
      }
      return { review };
    };

    routes.get("/orgs/:org/reviews", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await reviewData.list({ orgId: own.membership.orgId }));
    });

    routes.get("/orgs/:org/reviews/:id", async (c) => {
      const own = await ownReview(c);
      if (own.error) return own.error;
      return c.json(await reviewBody(reviewData, own.review, "app"));
    });

    routes.get("/orgs/:org/reviews/:id/aibom", async (c) => {
      const own = await ownReview(c);
      if (own.error) return own.error;
      return aibom(c, own.review);
    });

    routes.get("/orgs/:org/reviews/:id/pack", async (c) => {
      const own = await ownReview(c);
      if (own.error) return own.error;
      return packDownload(c, reviewData, own.review);
    });

    routes.get("/orgs/:org/reviews/:id/pack/trace", async (c) => {
      const own = await ownReview(c);
      if (own.error) return own.error;
      return traceDownload(c, reviewData, own.review);
    });

    // Conditions from signed reviews, for Actions; signed packs, for Evidence.
    routes.get("/orgs/:org/conditions", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await reviewData.orgConditions(own.membership.orgId));
    });

    routes.get("/orgs/:org/packs", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await reviewData.orgPacks(own.membership.orgId));
    });

    routes.get("/orgs/:org/reviews/:id/events", async (c) => {
      const own = await ownReview(c);
      if (own.error) return own.error;
      return streamEvents(c, reviewData, own.review);
    });

    // Actions: the confirmed findings, each with its fix and owner. The risk register: the
    // risks the architect accepted, each with an owner and an expiry.
    routes.get("/orgs/:org/actions", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await reviewData.orgFindings(own.membership.orgId, ["confirmed"]));
    });

    routes.get("/orgs/:org/risks", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await reviewData.orgFindings(own.membership.orgId, ["accepted_risk"]));
    });

    routes.get("/orgs/:org/systems", async (c) => {
      const own = await ownSystem(c, false);
      if (own.error) return own.error;
      return c.json(await deps.systems.list(own.membership.orgId));
    });

    routes.post("/orgs/:org/systems", async (c) => {
      const own = await ownSystem(c, true);
      if (own.error) return own.error;
      const body = AddSystemSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Give the system a name." }, 400);
      }
      const system = await deps.systems.add({
        orgId: own.membership.orgId,
        ...body.data,
        byId: c.get("person").id,
      });
      return c.json(system, 201);
    });

    for (const [method, handler] of [
      ["put", connectRepo],
      ["delete", removeRepo],
    ] as const) {
      routes.on(method.toUpperCase(), "/orgs/:org/systems/:system/repo", async (c) => {
        const own = await ownSystem(c, true);
        if (own.error) return own.error;
        if (!own.system) return c.json({ error: "No such system." }, 404);
        return handler(c, own.system, c.get("person").id, deps);
      });
    }
    for (const [method, handler] of [
      ["put", setEndpoint],
      ["delete", removeEndpoint],
    ] as const) {
      routes.on(method.toUpperCase(), "/orgs/:org/systems/:system/endpoint", async (c) => {
        const own = await ownSystem(c, true);
        if (own.error) return own.error;
        if (!own.system) return c.json({ error: "No such system." }, 404);
        return handler(c, own.system, c.get("person").id, deps);
      });
    }
  }

  // The architect's view of every customer, and the module switches. Every change needs a
  // reason and is logged with who made it.
  if (audience.id === "desk") {
    routes.get("/customers", async (c) =>
      c.json({
        features: FEATURES,
        customers: (await data.orgs()).map(({ id, name, features }) => ({ id, name, features })),
      }),
    );

    routes.put("/customers/:org/features/:feature", async (c) => {
      const org = await data.org(c.req.param("org"));
      if (!org) return c.json({ error: "No such customer." }, 404);
      const feature = FEATURES.find((each) => each === c.req.param("feature"));
      if (!feature) return c.json({ error: "No such module." }, 404);
      const body = FlagChangeSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Say why, in a few words." }, 400);
      }
      const change = await data.setFeature({
        orgId: org.id,
        feature,
        on: body.data.on,
        reason: body.data.reason,
        byId: c.get("person").id,
      });
      return c.json(change);
    });

    routes.get("/changes", async (c) => c.json(await data.changes()));

    // Reviews: queued here, run by the job runner, watched as a stream of saved events.
    // The versioned method: each agent card, its version and changelog, and its eval result.
    routes.get("/method", (c) => c.json(methodView()));

    // AI systems and their sources, for every customer. The architect approves each endpoint
    // before it can be tested: approved endpoints are the reviewer's allowlist.
    routes.get("/systems", async (c) => c.json(await deps.systems.list()));

    routes.get("/profiles", (c) => c.json(profilesView()));

    routes.post("/systems", async (c) => {
      const body = DeskAddSystemSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: body.error.issues[0]?.message ?? "Give the system a name." }, 400);
      }
      const org = await data.org(body.data.org);
      if (!org) return c.json({ error: "No such customer." }, 404);
      const system = await deps.systems.add({
        orgId: org.id,
        name: body.data.name,
        description: body.data.description,
        byId: c.get("person").id,
      });
      return c.json(system, 201);
    });

    const deskSystem =
      (handler: (c: Context<Env>, system: System, byId: string, deps: Deps) => Promise<Response>) =>
      async (c: Context<Env>) => {
        const system = await deps.systems.get(c.req.param("system") ?? "");
        if (!system) return c.json({ error: "No such system." }, 404);
        return handler(c, system, c.get("person").id, deps);
      };

    routes.put("/systems/:system/repo", deskSystem(connectRepo));
    routes.delete("/systems/:system/repo", deskSystem(removeRepo));
    routes.put("/systems/:system/endpoint", deskSystem(setEndpoint));
    routes.delete("/systems/:system/endpoint", deskSystem(removeEndpoint));
    routes.post(
      "/systems/:system/endpoint/approve",
      deskSystem(async (c, system, byId) => {
        if (!system.endpoint) return c.json({ error: "No endpoint is set." }, 404);
        if (system.endpoint.status === "approved") {
          return c.json({ error: "This endpoint is already approved." }, 409);
        }
        await deps.systems.approveEndpoint(system, byId);
        return c.json(await deps.systems.get(system.id));
      }),
    );

    // Go-live reviews are Assurance Team's work. With the team off for an organisation, nothing
    // new starts or changes, and what's already recorded can still be read.
    routes.use("/reviews/:id/*", async (c, next) => {
      if (c.req.method !== "GET" && !c.req.path.endsWith("/stop")) {
        const review = await reviewData.review(c.req.param("id"));
        if (review && !(await data.features(review.orgId)).includes("assurance-team")) {
          return c.json({ error: TEAM_OFF }, 409);
        }
      }
      await next();
    });

    routes.get("/reviews", async (c) =>
      c.json(await reviewData.list({ systemId: c.req.query("system") || undefined })),
    );

    // Queues a review of a system, checking it has something to review.
    const queueReview = async (c: Context<Env>, systemId: string) => {
      const system = await deps.systems.get(systemId);
      if (!system) return c.json({ error: "No such system." }, 404);
      if (!(await data.features(system.orgId)).includes("assurance-team")) {
        return c.json({ error: TEAM_OFF }, 409);
      }
      const down = await noEngine();
      if (down) return c.json({ error: down }, 503);
      if (system.endpoint?.status === "pending") {
        return c.json(
          {
            error:
              "The test endpoint isn't approved yet. Approve it, or remove it to run a design review.",
          },
          409,
        );
      }
      if (!system.repo && !system.endpoint) {
        return c.json({ error: "Connect a repository or a test endpoint first." }, 409);
      }
      const waiting = await reviewData.list({ systemId: system.id, limit: 50 });
      if (waiting.some((each) => each.status === "waiting_for_plan")) {
        return c.json(
          { error: "A review of this system is waiting for its plan. Accept or stop it first." },
          409,
        );
      }
      try {
        const review = await reviewData.queue({
          system,
          target: system.endpoint?.baseUrl ?? null,
          repoFullName: system.repo?.fullName ?? null,
          model: config.REVIEW_MODEL,
          methodVersion: METHOD.version,
          byId: c.get("person").id,
        });
        runner?.nudge();
        return c.json({ ...review, systemName: system.name }, 202);
      } catch (error) {
        if (error instanceof AlreadyRunning) {
          return c.json({ error: "A review of this system is already queued or running." }, 409);
        }
        throw error;
      }
    };

    routes.post("/reviews", async (c) => {
      const body = StartReviewSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Pick a system to review." }, 400);
      return queueReview(c, body.data.system);
    });

    // A stopped or failed review starts again from the top, as a new review of the same system.
    routes.post("/reviews/:id/again", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status === "queued" || review.status === "running") {
        return c.json({ error: "This review is still running." }, 409);
      }
      return queueReview(c, review.systemId);
    });

    routes.get("/reviews/:id", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      // Why it hasn't started, when it's waiting for the monthly budget.
      const waiting = await waitingFor(deps.db, { kind: GO_LIVE_REVIEW, ref: review.id });
      return c.json({ ...(await reviewBody(reviewData, review)), waiting });
    });

    routes.get("/reviews/:id/aibom", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      return aibom(c, review);
    });

    // The architect's call on each threat: accept, edit, drop (with a reason) or put back.
    routes.put("/reviews/:id/threats/:threat", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status !== "waiting_for_plan") {
        return c.json({ error: "The threat model can only change before the tests run." }, 409);
      }
      const body = DecideThreatSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Say accepted, dropped or proposed." }, 400);
      if (body.data.status === "dropped" && !body.data.reason) {
        return c.json({ error: "Say why you're dropping it." }, 400);
      }
      let edited: unknown;
      if (body.data.threat !== undefined) {
        const threat = ThreatSchema.safeParse(body.data.threat);
        if (!threat.success || threat.data.id !== c.req.param("threat")) {
          return c.json(
            {
              error: "The threat doesn't hold together.",
              problems: threat.success
                ? ["The threat's id can't change."]
                : threat.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
            },
            400,
          );
        }
        const unknown = threat.data.tests.filter((t) => !CATALOGUE_IDS.has(t));
        if (unknown.length) {
          return c.json(
            {
              error: "The threat doesn't hold together.",
              problems: unknown.map((t) => `${t} isn't a test`),
            },
            400,
          );
        }
        edited = threat.data;
      }
      const saved = await reviewData.decideThreat(
        review,
        c.req.param("threat"),
        { status: body.data.status, data: edited, reason: body.data.reason ?? null },
        c.get("person").id,
      );
      if (!saved) return c.json({ error: "No such threat." }, 404);
      return c.json(await reviewBody(reviewData, review));
    });

    // Accepting the plan makes the test plan from the accepted threats and runs the tests.
    routes.post("/reviews/:id/plan", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status !== "waiting_for_plan") {
        return c.json({ error: "This review isn't waiting for its plan." }, 409);
      }
      const down = await noEngine();
      if (down) return c.json({ error: down }, 503);
      const body = AcceptPlanSchema.safeParse(await c.req.json().catch(() => ({})));
      if (!body.success) return c.json({ error: "Send acceptRest as true or false." }, 400);
      const byId = c.get("person").id;
      let threats = await reviewData.threats(review.id);
      const open = threats.filter((t) => t.status === "proposed");
      if (open.length && !body.data.acceptRest) {
        return c.json(
          {
            error: `Accept or drop each threat first: ${open.map((t) => t.id).join(", ")} ${open.length === 1 ? "is" : "are"} still open.`,
          },
          409,
        );
      }
      for (const t of open) {
        await reviewData.decideThreat(review, t.id, { status: "accepted", reason: null }, byId);
      }
      threats = await reviewData.threats(review.id);
      const plan = testPlan(threats as PlannedThreat[], TEST_IDS);
      await reviewData.acceptPlan(review, plan, byId);
      runner?.nudge();
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
    });

    // The architect's triage of each finding: confirm it with a fix and an owner, mark it a
    // false positive with a reason, accept the risk with an owner and expiry, or reopen it.
    routes.put("/reviews/:id/findings/:finding", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "Findings are triaged after the tests and before sign-off." }, 409);
      }
      const body = TriageSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json(
          {
            error:
              "Confirm with a fix and an owner, give a reason for a false positive, or give an owner, an expiry and a reason to accept the risk.",
          },
          400,
        );
      }
      if (body.data.status === "accepted_risk") {
        const today = new Date().toISOString().slice(0, 10);
        if (body.data.expiresOn <= today) {
          return c.json({ error: "An accepted risk needs an expiry after today." }, 400);
        }
      }
      const saved = await reviewData.triageFinding(
        review,
        c.req.param("finding"),
        body.data,
        c.get("person").id,
      );
      if (!saved) return c.json({ error: "No such finding." }, 404);
      return c.json(await reviewBody(reviewData, review));
    });

    // Fix and Prevent: the fixer drafts a fix and a guardrail for each confirmed finding.
    routes.post("/reviews/:id/fix", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      const down = await noEngine();
      if (down) return c.json({ error: down }, 503);
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "Fixes are drafted after the tests and before sign-off." }, 409);
      }
      const confirmed = (await reviewData.findings(review.id)).filter(
        (f) => f.status === "confirmed",
      );
      const proposed = await reviewData.proposals(review.id);
      const todo = confirmed.filter((f) => !proposed.some((p) => p.finding === f.id));
      if (todo.length === 0) {
        return c.json(
          {
            error: confirmed.length
              ? "Each confirmed finding already has its proposals."
              : "Confirm a finding first.",
          },
          409,
        );
      }
      await reviewData.queuePhase(review, "fix", c.get("person").id, {
        findings: todo.map((f) => f.id),
      });
      runner?.nudge();
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
    });

    // Retest: rerun the tests behind every finding that isn't a false positive, twice each, on
    // the same plan and engine version. "Retest all" reruns the rest of the plan as well.
    routes.post("/reviews/:id/retest", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      const down = await noEngine();
      if (down) return c.json({ error: down }, 503);
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "Retest runs after the tests and before sign-off." }, 409);
      }
      if (!review.target) {
        return c.json({ error: "A retest needs the approved test endpoint." }, 409);
      }
      const body = RetestSchema.safeParse(await c.req.json().catch(() => ({})));
      if (!body.success) return c.json({ error: "Send { all: true } or nothing." }, 400);
      const all = body.data.all ?? false;
      const findings = (await reviewData.findings(review.id)).filter(
        (f) => f.status !== "false_positive",
      );
      if (findings.length === 0 && !all) {
        return c.json({ error: "Nothing broke, so there is nothing to retest." }, 409);
      }
      await reviewData.queuePhase(review, "retest", c.get("person").id, {
        all,
        findings: findings.map((f) => f.id),
      });
      runner?.nudge();
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
    });

    // Sign off: the architect signs the go-live decision with a fresh sign-in. Signing builds
    // the evidence pack, records its hash and the trace's, turns each condition into an action,
    // and locks the review.
    routes.post("/reviews/:id/sign", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status !== "waiting_for_sign_off") {
        return c.json(
          {
            error:
              review.status === "signed"
                ? "This review is already signed off. Changes need a new review."
                : "Only a review waiting for sign-off can be signed.",
          },
          409,
        );
      }
      const body = SignSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json(
          { error: body.error.issues[0]?.message ?? "Pick a decision and say why." },
          400,
        );
      }
      const { result, reasons, conditions } = body.data;
      if (Date.now() / 1000 - c.get("signedInAt") > SIGN_FRESH_SECONDS) {
        return c.json(
          {
            error: "Sign in again to sign off: it needs a sign-in from the last 10 minutes.",
            reauth: true,
          },
          401,
        );
      }
      if (result === "go" && conditions.length) {
        return c.json({ error: "A plain go has no conditions. Use go with conditions." }, 400);
      }
      if (result === "go-with-conditions" && conditions.length === 0) {
        return c.json({ error: "Go with conditions needs at least one condition." }, 400);
      }
      const today = new Date().toISOString().slice(0, 10);
      if (conditions.some((x) => x.dueOn <= today)) {
        return c.json({ error: "Each condition needs a due date after today." }, 400);
      }
      const findings = await reviewData.findings(review.id);
      if (result === "go") {
        const open = findings.filter(
          (f) =>
            f.status !== "false_positive" &&
            f.status !== "accepted_risk" &&
            f.retest?.outcome !== "fixed",
        );
        if (open.length) {
          return c.json(
            {
              error: `Not a plain go: ${open.map((f) => f.id).join(", ")} still break or haven't been retested fixed.`,
            },
            409,
          );
        }
      }
      const person = c.get("person");
      const proposals = await reviewData.proposals(review.id);
      const steps = await reviewData.steps(review.id);
      const mapping = (review.controls as { mappings?: ControlMapping[] } | null)?.mappings ?? [];
      const checked = review.systemMap ? parseMap(review.systemMap) : null;
      const signedAt = new Date().toISOString();
      const trace = packTrace(review, steps);
      const unsigned = {
        result,
        reasons,
        conditions: conditions.map((x, i) => ({ ...x, id: `c${String(i + 1)}` })),
        signedBy: { id: person.id, name: person.name },
        signedAt,
        traceSha256: sha256(JSON.stringify(trace)),
      };
      const html = buildPack({
        review,
        map: checked?.ok ? checked.map : null,
        threats: await reviewData.threats(review.id),
        findings,
        proposals,
        controls: assessControls(
          mapping,
          findings.map(controlFinding),
          proposals,
          review.target !== null && review.proposed !== null,
        ),
        steps,
        signoff: unsigned,
      });
      const signed = await reviewData.signOff(
        review,
        { ...unsigned, packSha256: sha256(html) },
        { html, trace },
      );
      if (!signed)
        return c.json({ error: "Only a review waiting for sign-off can be signed." }, 409);
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null);
    });

    routes.get("/reviews/:id/pack", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      return packDownload(c, reviewData, review);
    });

    routes.get("/reviews/:id/pack/trace", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      return traceDownload(c, reviewData, review);
    });

    // Map controls: the compliance mapper maps the findings, fixes and guardrails to the checked
    // control table. Run it again after a retest or an approval to refresh the mapping.
    routes.post("/reviews/:id/controls", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      const down = await noEngine();
      if (down) return c.json({ error: down }, 503);
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "Controls are mapped after the tests and before sign-off." }, 409);
      }
      await reviewData.queuePhase(review, "controls", c.get("person").id);
      runner?.nudge();
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null, 202);
    });

    // The architect approves or rejects each proposal. Approving applies it: on a local demo
    // target, the matching gap closes through the review endpoint; for a real customer, it
    // goes on their Actions page with the change attached. Nothing is applied otherwise.
    routes.put("/reviews/:id/proposals/:proposal", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status !== "waiting_for_sign_off") {
        return c.json({ error: "Proposals are decided before sign-off." }, 409);
      }
      const body = DecideProposalSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) {
        return c.json({ error: "Approve it, or reject it with a reason." }, 400);
      }
      const proposal = (await reviewData.proposals(review.id)).find(
        (p) => p.id === c.req.param("proposal"),
      );
      if (!proposal) return c.json({ error: "No such proposal." }, 404);
      if (proposal.status !== "proposed") {
        return c.json({ error: "This proposal is already decided." }, 409);
      }
      const finding = (await reviewData.findings(review.id)).find((f) => f.id === proposal.finding);
      const person = c.get("person");
      let applied: { gap: string; ok: boolean; error?: string } | null = null;
      if (body.data.status === "approved" && finding && isAccessTest(finding.test)) {
        const sources = await deps.prepare(review).catch(() => null);
        const target = sources?.target ?? null;
        const gap = target?.gaps?.[proposal.kind === "fix" ? "fix" : "guardrail"];
        if (target && gap) {
          const closed = await closeGap(
            target,
            gap,
            `${person.name} approved the ${proposal.kind} for ${finding.id} on ArcVault desk`,
          );
          applied = { gap, ...closed };
        }
      }
      const saved = await reviewData.decideProposal(
        review,
        proposal.id,
        {
          status: body.data.status,
          reason: body.data.status === "rejected" ? body.data.reason : null,
          applied,
        },
        person.id,
      );
      if (!saved) return c.json({ error: "This proposal is already decided." }, 409);
      // The architect's call is a step on the timeline, after the fixer's.
      const steps = await reviewData.steps(review.id);
      const fix = proposal.kind === "fix";
      await reviewData.addEvent(review, "step", {
        n: steps.length + 1,
        method: fix ? "fix" : "prevent",
        sub: fix ? "fix" : "guardrail",
        stage: "build",
        team: "green",
        agent: "architect",
        title: `${fix ? "Fix" : "Guardrail"} ${body.data.status}: ${finding?.title ?? proposal.finding}`,
        call: `${body.data.status === "approved" ? "approve" : "reject"}("${proposal.id}")`,
        result:
          body.data.status === "rejected"
            ? `Rejected by ${person.name}: ${body.data.reason}`
            : applied?.ok
              ? `Approved by ${person.name}. Closed ${applied.gap} on the local target, so the retest runs against the fixed system.`
              : applied
                ? `Approved by ${person.name}. Couldn't close ${applied.gap} on the target: ${applied.error ?? "no answer"}.`
                : `Approved by ${person.name}. It goes to the customer as an action, with the change attached.`,
        outcome: "info",
        tags: finding?.asi ? [`OWASP ${finding.asi}`] : [],
        ms: 0,
      });
      return c.json(await reviewBody(reviewData, review));
    });

    // The architect corrects the mapper's map, saying why. Checked like the mapper's own.
    routes.put("/reviews/:id/map", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (review.status === "signed") {
        return c.json({ error: "This review is signed off. Its map can't change." }, 409);
      }
      if (!review.systemMap) return c.json({ error: "This review has no system map yet." }, 409);
      const body = CorrectMapSchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ error: "Send the corrected map and a reason." }, 400);
      const checked = parseMap(body.data.map);
      if (!checked.ok) {
        return c.json({ error: "The map doesn't hold together.", problems: checked.errors }, 400);
      }
      await reviewData.correctMap(review, checked.map, c.get("person").id, body.data.reason);
      const saved = await reviewData.review(review.id);
      return c.json(saved ? await reviewBody(reviewData, saved) : null);
    });

    routes.get("/reviews/:id/trace", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      const trace = review ? await reviewData.trace(review.id) : null;
      if (!trace) return c.json({ error: "This review has no trace yet." }, 404);
      return c.json(trace);
    });

    routes.post("/reviews/:id/stop", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      if (!["queued", "running", "waiting_for_plan"].includes(review.status)) {
        return c.json({ error: "This review isn't running." }, 409);
      }
      await reviewData.requestStop(review, c.get("person").id);
      return c.json({ stopping: true }, 202);
    });

    routes.get("/reviews/:id/events", async (c) => {
      const review = await reviewData.review(c.req.param("id"));
      if (!review) return c.json({ error: "No such review." }, 404);
      return streamEvents(c, reviewData, review);
    });
  }

  return routes;
}

export function createApp(
  config: Config,
  db: Db,
  runner: Runner | null = null,
  github: GitHub | null = githubFrom(config),
  files: FileStore = folderStore(config.FILES_DIR),
): Hono<Env> {
  const deps: Deps = {
    db,
    data: repo(db),
    reviewData: reviews(db),
    systems: systems(db),
    sealer: sealerFrom(config),
    github,
    runner,
    noEngine: () => (runner ? Promise.resolve(null) : noEngine(db)),
    prepare: preparer({ systems: systems(db), sealer: sealerFrom(config), github }),
  };
  const app = new Hono<Env>();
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
  for (const audience of AUDIENCES) {
    app.route(audience.prefix, audienceRoutes(audience, config, deps));
  }
  app.route(
    WORK.prefix,
    workRoutes(config, {
      db,
      files,
      rules: {
        rules: rules(db),
        github,
        publicGitHub: publicGitHub({ apiUrl: config.GITHUB_API_URL }),
        webUrl: gitHubWeb(config.GITHUB_API_URL),
      },
    }).routes,
  );
  app.notFound((c) => c.json({ error: "Not found." }, 404));
  app.onError((error, c) => {
    // A refusal the middleware raised (such as a cross-site post) keeps its own status.
    if (error instanceof HTTPException) return error.getResponse();
    console.error("Request failed", error);
    return c.json({ error: "Something went wrong." }, 500);
  });
  return app;
}
