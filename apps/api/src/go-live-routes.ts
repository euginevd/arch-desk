import { METHOD, methodView } from "@arch-desk/assurance";
import type { Reach } from "@arch-desk/engine";
import { z } from "zod";
import { waitingFor } from "./budget.ts";
import type { Sealer } from "./crypto.ts";
import type { Db } from "./db.ts";
import type { GitHub } from "./github.ts";
import { goLiveSteps } from "./go-live-steps.ts";
import { aibom, packDownload, reviewBody, streamEvents, traceDownload } from "./go-live-view.ts";
import { spend } from "./limits.ts";
import type { Prepare } from "./prepare.ts";
import { AlreadyRunning, GO_LIVE_REVIEW, type Review, type Reviews } from "./reviews.ts";
import { type Action, can } from "./roles.ts";
import type { Runner } from "./runner.ts";
import {
  AddSystemSchema,
  cantReach,
  connectRepo,
  profilesView,
  removeEndpoint,
  removeRepo,
  setEndpoint,
} from "./system-routes.ts";
import type { System, Systems } from "./systems.ts";
import type { Method, On, WorkContext } from "./work.ts";

// Go-live testing: the AI systems, their sources and their reviews. It's Assurance Team's work, so
// with the team off nothing here answers. Everything is scoped to the person's own organisation:
// another one's system or review gets the same answer as one that isn't there.

const StartReviewSchema = z.object({ system: z.string().min(1).max(100) });
const TEAM_OFF = "Assurance Team is switched off.";

export interface GoLiveDeps {
  db: Db;
  reviewData: Reviews;
  systems: Systems;
  /** null when the API has no ENDPOINT_KEY: endpoints can't be added. */
  sealer: Sealer | null;
  /** null when the API has no GitHub App: repositories can't be connected. */
  github: GitHub | null;
  /** An engine in this process, for tests. Null in production, where it has its own container. */
  runner: Runner | null;
  /**
   * Why nothing can go to the model now: no engine is running, or nobody has confirmed what the
   * model's provider keeps. Null when it can.
   */
  noEngine: (orgId: string) => Promise<string | null>;
  /** The review's sources, as the runner reads them: for applying an approved fix. */
  prepare: Prepare;
  /** Which networks a test endpoint may be on. */
  reach: Reach;
  /** The model a queued review names. */
  model: string;
}

/** One of the architect's calls on a review of their own organisation. */
export type Run = (
  method: Method,
  path: string,
  work: (c: WorkContext, review: Review) => Promise<Response>,
) => void;

export function goLiveRoutes(on: On, deps: GoLiveDeps) {
  const { reviewData, runner, noEngine, systems } = deps;
  const org = (c: WorkContext) => c.get("worker").orgId;

  const team = (
    method: Method,
    path: string,
    action: Action,
    work: (c: WorkContext) => Promise<Response>,
  ) => {
    on(method, `/testing${path}`, action, async (c) =>
      c.get("worker").features.includes("assurance-team")
        ? work(c)
        : c.json({ error: TEAM_OFF, reason: "team-off" }, 409),
    );
  };

  const withReview =
    (work: (c: WorkContext, review: Review) => Promise<Response>) => async (c: WorkContext) => {
      const review = await reviewData.review(c.req.param("id") ?? "");
      if (review?.orgId !== org(c)) return c.json({ error: "No such review." }, 404);
      return work(c, review);
    };
  const read = (path: string, work: (c: WorkContext, review: Review) => Promise<Response>) => {
    team("GET", path, "testing.read", withReview(work));
  };
  const run: Run = (method, path, work) => {
    team(method, path, "testing.run", withReview(work));
  };

  // The versioned method: each agent card, its version and changelog, and its eval result.
  team("GET", "/method", "testing.run", (c) => Promise.resolve(c.json(methodView())));

  // The AI systems and their sources. The architect approves each endpoint before it can be
  // tested: approved endpoints are the reviewer's allowlist.
  team("GET", "/profiles", "testing.connect", (c) => Promise.resolve(c.json(profilesView())));
  team("GET", "/systems", "testing.read", async (c) => c.json(await systems.list(org(c))));

  team("POST", "/systems", "testing.connect", async (c) => {
    const body = AddSystemSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) {
      return c.json({ error: body.error.issues[0]?.message ?? "Give the system a name." }, 400);
    }
    const system = await systems.add({ orgId: org(c), ...body.data, byId: c.get("worker").id });
    return c.json(system, 201);
  });

  const system = (
    method: Method,
    path: string,
    action: Action,
    work: (c: WorkContext, system: System, byId: string, deps: GoLiveDeps) => Promise<Response>,
  ) => {
    team(method, `/systems/:system${path}`, action, async (c) => {
      const found = await systems.get(c.req.param("system") ?? "");
      if (found?.orgId !== org(c)) return c.json({ error: "No such system." }, 404);
      return work(c, found, c.get("worker").id, deps);
    });
  };
  system("PUT", "/repo", "testing.connect", connectRepo);
  system("DELETE", "/repo", "testing.connect", removeRepo);
  system("PUT", "/endpoint", "testing.connect", setEndpoint);
  system("DELETE", "/endpoint", "testing.connect", removeEndpoint);
  system("POST", "/endpoint/approve", "testing.run", async (c, found, byId) => {
    if (!found.endpoint) return c.json({ error: "No endpoint is set." }, 404);
    if (found.endpoint.status === "approved") {
      return c.json({ error: "This endpoint is already approved." }, 409);
    }
    const no = await cantReach(found.endpoint.baseUrl, deps.reach);
    if (no) return c.json({ error: no }, 409);
    await systems.approveEndpoint(found, byId);
    return c.json(await systems.get(found.id));
  });

  // What the reviews left to do: confirmed findings with their fix and owner, the conditions a
  // decision was signed with, and each signed evidence pack.
  team("GET", "/actions", "testing.read", async (c) =>
    c.json(await reviewData.orgFindings(org(c), ["confirmed"])),
  );
  team("GET", "/conditions", "testing.read", async (c) =>
    c.json(await reviewData.orgConditions(org(c))),
  );
  team("GET", "/packs", "testing.read", async (c) => c.json(await reviewData.orgPacks(org(c))));

  // Reviews: queued here, run by the engine, watched as a stream of saved events.
  team("GET", "/reviews", "testing.read", async (c) =>
    c.json(await reviewData.list({ orgId: org(c), systemId: c.req.query("system") || undefined })),
  );

  // Queues a review of a system, checking it has something to review.
  const queueReview = async (c: WorkContext, systemId: string) => {
    const system = await systems.get(systemId);
    if (system?.orgId !== org(c)) return c.json({ error: "No such system." }, 404);
    const down = await noEngine(org(c));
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
    await spend(deps.db, "reviews", c.get("worker").id);
    try {
      const review = await reviewData.queue({
        system,
        target: system.endpoint?.baseUrl ?? null,
        repoFullName: system.repo?.fullName ?? null,
        model: deps.model,
        methodVersion: METHOD.version,
        byId: c.get("worker").id,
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

  team("POST", "/reviews", "testing.run", async (c) => {
    const body = StartReviewSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Pick a system to review." }, 400);
    return queueReview(c, body.data.system);
  });

  // A stopped or failed review starts again from the top, as a new review of the same system.
  run("POST", "/reviews/:id/again", async (c, review) => {
    if (review.status === "queued" || review.status === "running") {
      return c.json({ error: "This review is still running." }, 409);
    }
    return queueReview(c, review.systemId);
  });

  run("POST", "/reviews/:id/stop", async (c, review) => {
    if (!["queued", "running", "waiting_for_plan"].includes(review.status)) {
      return c.json({ error: "This review isn't running." }, 409);
    }
    await reviewData.requestStop(review, c.get("worker").id);
    return c.json({ stopping: true }, 202);
  });

  read("/reviews/:id", async (c, review) =>
    c.json({
      ...(await reviewBody(reviewData, review, can(c.get("worker").roles, "testing.run"))),
      // Why it hasn't started, when it's waiting for the monthly budget.
      waiting: await waitingFor(deps.db, { kind: GO_LIVE_REVIEW, ref: review.id }),
    }),
  );
  read("/reviews/:id/aibom", (c, review) => Promise.resolve(aibom(c, review)));
  read("/reviews/:id/pack", (c, review) => packDownload(c, reviewData, review));
  read("/reviews/:id/pack/trace", (c, review) => traceDownload(c, reviewData, review));
  read("/reviews/:id/events", (c, review) => Promise.resolve(streamEvents(c, reviewData, review)));

  run("GET", "/reviews/:id/trace", async (c, review) => {
    const trace = await reviewData.trace(review.id);
    if (!trace) return c.json({ error: "This review has no trace yet." }, 404);
    return c.json(trace);
  });

  goLiveSteps(run, deps);
}
