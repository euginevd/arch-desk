import { METHOD, readAgent } from "@arch-desk/assurance";
import type { Reach } from "@arch-desk/engine";
import { z } from "zod";
import { waitingFor } from "./budget.ts";
import type { Sealer } from "./crypto.ts";
import type { Db } from "./db.ts";
import type { GitHubFor } from "./github-app.ts";
import { inForce } from "./go-live-design.ts";
import { goLivePages, seesAll } from "./go-live-pages.ts";
import { isCurrent } from "./go-live-stage.ts";
import { goLiveSteps } from "./go-live-steps.ts";
import { aibom, packDownload, reviewBody, streamEvents, traceDownload } from "./go-live-view.ts";
import { spend } from "./limits.ts";
import { packTrace } from "./pack.ts";
import type { Prepare } from "./prepare.ts";
import { AlreadyRunning, GO_LIVE_REVIEW, type Review, type Reviews } from "./reviews.ts";
import type { Action } from "./roles.ts";
import type { Runner } from "./runner.ts";
import {
  cantReach,
  connectRepo,
  profilesView,
  removeEndpoint,
  removeRepo,
  setEndpoint,
} from "./system-routes.ts";
import type { System, Systems } from "./systems.ts";
import { type Method, type On, param, type WorkContext } from "./work.ts";

// Go-live: the systems built from signed designs, and the reviews that decide whether each one goes
// live. It's Assurance Team's work, so with the team off nothing here answers. A named architect
// sees every system in the organisation, and a project team only what's built from its own designs.
// Anything else gets the same answer as something that isn't there.

const StartReviewSchema = z.object({ system: z.string().min(1).max(100) });
const DesignSchema = z.object({ design: z.string().min(1).max(100) });
const TEAM_OFF = "Assurance Team is switched off.";

export interface GoLiveDeps {
  db: Db;
  reviewData: Reviews;
  systems: Systems;
  /** null when the API has no ENDPOINT_KEY: endpoints can't be added. */
  sealer: Sealer | null;
  /** The organisation's GitHub App. Before there is one, repositories can't be connected. */
  github: GitHubFor;
  /** An engine in this process, for tests. Null in production, where it has its own container. */
  runner: Runner | null;
  /**
   * Why nothing can go to the model now: no engine is running, or nobody has confirmed what the
   * model's provider keeps. Null when it can.
   */
  noEngine: (orgId: string) => Promise<string | null>;
  /** The review's sources, as the runner reads them: for a fix made on a local stand-in. */
  prepare: Prepare;
  /** Which networks a test endpoint may be on. */
  reach: Reach;
  /** The model a queued review names. */
  model: string;
}

/** One of the calls that change a review. An old one, with no design behind it, never changes. */
export type Run = (
  method: Method,
  path: string,
  work: (c: WorkContext, review: Review) => Promise<Response>,
  /** The architect's, unless it says otherwise. */
  action?: Action,
) => void;

export const OLD_REVIEW =
  "This review is from before go-live reviews started from a signed design, so it can only be read.";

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

  const pages = goLivePages(deps.db);

  /** Whether what's built from this design is the person's to see. No design: architects only. */
  const sees = async (c: WorkContext, designId: string | null) => {
    const worker = c.get("worker");
    if (seesAll(worker)) return true;
    if (!designId) return false;
    const { rows } = await deps.db.query(
      "SELECT 1 FROM designs WHERE org_id = $1 AND id = $2 AND team_id = ANY($3::text[])",
      [worker.orgId, designId, worker.teams.map((each) => each.id)],
    );
    return rows.length > 0;
  };

  const withReview =
    (work: (c: WorkContext, review: Review) => Promise<Response>) => async (c: WorkContext) => {
      const review = await reviewData.review(param(c, "id"));
      if (review?.orgId !== org(c) || !(await sees(c, review.design?.id ?? null))) {
        return c.json({ error: "No such review." }, 404);
      }
      return work(c, review);
    };
  const read = (
    path: string,
    work: (c: WorkContext, review: Review) => Promise<Response>,
    action: Action = "testing.read",
  ) => {
    team("GET", path, action, withReview(work));
  };
  const run: Run = (method, path, work, action = "testing.run") => {
    team(
      method,
      path,
      action,
      withReview((c, review) =>
        review.design
          ? work(c, review)
          : Promise.resolve(c.json({ error: OLD_REVIEW, reason: "old" }, 409)),
      ),
    );
  };

  // The list: each system built from a signed design, where it is, and who has it now.
  team("GET", "/board", "testing.read", async (c) => {
    const worker = c.get("worker");
    const [rows, old] = await Promise.all([pages.rows(worker), pages.old(worker)]);
    return c.json({ rows, old });
  });
  // One system's page. `review` opens an earlier one.
  team("GET", "/designs/:id", "testing.read", async (c) => {
    const page = await pages.page(c.get("worker"), param(c, "id"), c.req.query("review") ?? null);
    if (!page) return c.json({ error: "No signed design like that." }, 404);
    const ref = page.review?.review.id;
    return c.json({
      ...page,
      // Why it hasn't started, when it's waiting for the monthly budget.
      waiting: ref ? await waitingFor(deps.db, { kind: GO_LIVE_REVIEW, ref }) : null,
    });
  });

  // An agent a review names, at that version: one of the analysts, or one they replaced.
  team("GET", "/agents/:ref", "testing.run", (c) => {
    const [name = "", version = ""] = param(c, "ref").split("@");
    const found = readAgent(name, version);
    if (!found) {
      return Promise.resolve(c.json({ error: "That version's words weren't kept." }, 404));
    }
    const { agent, ...rest } = found;
    const { system, tools, reads, limits, changelog } = agent;
    return Promise.resolve(c.json({ ...rest, persona: system, tools, reads, limits, changelog }));
  });

  // The systems and what a review reads. The architect approves each endpoint before anything is
  // sent to it: approved endpoints are the only addresses a test can reach.
  team("GET", "/profiles", "testing.connect", (c) => Promise.resolve(c.json(profilesView())));

  team("POST", "/systems", "testing.connect", async (c) => {
    const body = DesignSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "Say which design it's built from." }, 400);
    const page = await pages.page(c.get("worker"), body.data.design, null);
    if (!page) return c.json({ error: "No signed design like that." }, 404);
    const { id, name } = page.design;
    return c.json(await systems.forDesign({ id, orgId: org(c), name }, c.get("worker").id), 201);
  });

  const system = (
    method: Method,
    path: string,
    action: Action,
    work: (c: WorkContext, system: System, byId: string, deps: GoLiveDeps) => Promise<Response>,
  ) => {
    team(method, `/systems/:system${path}`, action, async (c) => {
      const found = await systems.get(c.req.param("system") ?? "");
      if (found?.orgId !== org(c) || !(await sees(c, found.designId))) {
        return c.json({ error: "No such system." }, 404);
      }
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

  // Queues a review of a system, checking it has something to review.
  const queueReview = async (c: WorkContext, systemId: string) => {
    const system = await systems.get(systemId);
    if (system?.orgId !== org(c)) return c.json({ error: "No such system." }, 404);
    const design = system.designId && (await inForce(deps.db, org(c), system.designId));
    if (!design) {
      return c.json({ error: "Tests come from a signed design, and this system has none." }, 409);
    }
    const down = await noEngine(org(c));
    if (down) return c.json({ error: down }, 503);
    if (system.endpoint?.status === "pending") {
      return c.json(
        {
          error: "The test endpoint isn't approved yet. Approve it, or remove it.",
        },
        409,
      );
    }
    if (!system.repo && !system.endpoint) {
      return c.json({ error: "Connect a repository or a test endpoint first." }, 409);
    }
    const byId = c.get("worker").id;
    const all = await reviewData.list({ systemId: system.id, limit: 50 });
    if (all.some((each) => isCurrent(each, design) && each.signoff?.designWrong)) {
      return c.json(
        { error: "This design was found wrong. Its team sends a new version first." },
        409,
      );
    }
    const open = all.filter((each) =>
      ["waiting_for_plan", "waiting_for_sign_off"].includes(each.status),
    );
    if (open.some((each) => each.design && isCurrent(each, design))) {
      return c.json({ error: "A review of this system is open. Finish it or stop it first." }, 409);
    }
    await spend(deps.db, "reviews", byId);
    // One left open on an older design has nothing left to decide.
    for (const each of open) if (each.design) await reviewData.requestStop(each, byId);
    try {
      const review = await reviewData.queue({
        system,
        design: {
          id: system.designId ?? "",
          ...{ decisionId: design.decisionId, version: design.version },
        },
        target: system.endpoint?.baseUrl ?? null,
        repoFullName: system.repo?.fullName ?? null,
        model: deps.model,
        methodVersion: METHOD.version,
        byId,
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

  run("POST", "/reviews/:id/stop", async (c, review) => {
    if (["signed", "stopped", "failed"].includes(review.status)) {
      return c.json({ error: "This review has ended." }, 409);
    }
    await reviewData.requestStop(review, c.get("worker").id);
    return c.json({ stopping: true }, 202);
  });

  read("/reviews/:id", async (c, review) =>
    c.json({
      ...(await reviewBody(deps.db, review, c.get("worker"))),
      waiting: await waitingFor(deps.db, { kind: GO_LIVE_REVIEW, ref: review.id }),
    }),
  );
  read("/reviews/:id/aibom", (c, review) => Promise.resolve(aibom(c, review)));
  read("/reviews/:id/pack", (c, review) => packDownload(c, reviewData, review));
  read("/reviews/:id/pack/trace", (c, review) => traceDownload(c, reviewData, review));
  // The analysts' working as it happens. It names findings nobody has looked at yet, so it's the
  // architect's alone.
  read(
    "/reviews/:id/events",
    (c, review) => Promise.resolve(streamEvents(c, reviewData, review)),
    "testing.run",
  );
  read(
    "/reviews/:id/trace",
    async (c, review) =>
      c.json(
        (await reviewData.trace(review.id)) ?? packTrace(review, await reviewData.steps(review.id)),
      ),
    "testing.run",
  );

  goLiveSteps(run, deps);
}
