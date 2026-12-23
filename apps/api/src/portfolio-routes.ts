import { DOES, endingSoon, PLANNERS } from "@arch-desk/portfolio";
import { gapsIn, type System } from "@arch-desk/schemas";
import { z } from "zod";
import { titleOf } from "./accuracy.ts";
import { waitingFor } from "./budget.ts";
import type { Db } from "./db.ts";
import { inventory } from "./inventory.ts";
import { noEngine } from "./jobs.ts";
import { type Plan, portfolio, PORTFOLIO_PLAN } from "./portfolio.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import type { Action } from "./roles.ts";
import { rules } from "./rules.ts";
import {
  check,
  fresh,
  json,
  type Method,
  type On,
  param,
  stale,
  type WorkContext,
  Words,
} from "./work.ts";

// The Portfolio page: every system the organisation runs, and the plan for what changes next. It's
// Portfolio Team's work, so with the team off nothing here answers.

const TEAM_OFF = "Portfolio Team is switched off.";
const DecideSchema = z.strictObject({
  result: z.enum(["sign", "send-back"]),
  reasons: Words(4000),
});

/** One system as the page lists it, with what plain code can say is wrong. */
const systemView = (system: System, ending: ReadonlySet<string>) => ({
  code: system.code,
  name: system.name,
  owner: system.owner,
  lifecycle: system.lifecycle,
  runsOn: system.runsOn,
  yearlyCost: system.yearlyCost,
  endOfLife: system.endOfLife,
  about: system.about,
  design: system.design,
  /** False for a design signed here that nobody has added to the list yet. */
  listed: system.path !== null,
  gaps: gapsIn(system),
  /** Its support has ended, or ends within a year. */
  ending: ending.has(system.code),
});
const systemsView = (systems: readonly System[], today: string) => {
  const ending = new Set(endingSoon(systems, today).map((each) => each.code));
  return systems.map((each) => systemView(each, ending));
};

/** Each planner's part in the plan, in the order they work. The lead's is its first and its last. */
function plannersIn(plan: Plan) {
  const steps = ["scope", ...PLANNERS.filter((name) => name !== "lead-planner"), "draft"];
  return steps.map((step) => {
    const name = PLANNERS.find((each) => each === step) ?? "lead-planner";
    const task = plan.tasks.find((each) => each.step === step);
    return {
      step,
      name,
      title: titleOf(name),
      does:
        step === "scope"
          ? "Hands out the work."
          : step === "draft"
            ? "Writes the plan."
            : DOES[name],
      ref: task?.agent ?? null,
      status: task?.status ?? "waiting",
      problem: task?.problem ?? null,
    };
  });
}

const planView = (plan: Plan, waiting: string | null) => ({
  id: plan.id,
  status: plan.status,
  /** Why it hasn't started, when it's the budget. */
  waiting,
  rules: plan.given.rules,
  systems: systemsView(plan.given.systems, plan.given.today),
  planners: plannersIn(plan),
  gaps: plan.gaps,
  draft: plan.draft,
  askedBy: plan.askedBy,
  askedAt: plan.askedAt,
  decided: plan.decided,
  replaces: plan.replaces,
  replacedBy: plan.replacedBy,
});

export function portfolioRoutes(on: On, deps: { db: Db; terms: ProviderTerms }) {
  const { db, terms } = deps;
  const store = portfolio(db);
  const org = (c: WorkContext) => c.get("worker").orgId;

  const run = (
    method: Method,
    path: string,
    action: Action,
    work: (c: WorkContext) => Response | Promise<Response>,
  ) => {
    on(method, `/portfolio${path}`, action, async (c) =>
      c.get("worker").features.includes("portfolio-team")
        ? work(c)
        : c.json({ error: TEAM_OFF, reason: "team-off" }, 409),
    );
  };
  const cantPlan = async (orgId: string) =>
    (await noEngine(db, "Plans can't run yet")) ?? (await terms.stop(orgId));
  const show = async (c: WorkContext, id: string) => {
    const plan = await store.plan(org(c), id);
    if (!plan) return c.json({ error: "No such plan." }, 404);
    return c.json(planView(plan, await waitingFor(db, { kind: PORTFOLIO_PLAN, ref: id })));
  };

  run("GET", "", "portfolio.read", async (c) => {
    const orgId = org(c);
    const [inUse, plans, notNow] = await Promise.all([
      rules(db).inUse(orgId),
      store.list(orgId),
      cantPlan(orgId),
    ]);
    const version = inUse?.version.version;
    const list = version ? await inventory(db).load(orgId, version) : null;
    const today = new Date().toISOString().slice(0, 10);
    return c.json({
      /** Where the list comes from, or null while no rules are published. */
      rules: inUse && { source: inUse.version.source, version: version ?? null },
      systems: systemsView(list?.systems ?? [], today),
      problems: list?.problems ?? [],
      plans,
      /** Why a plan can't be made now, or null when it can. */
      notNow,
    });
  });

  run("GET", "/plans/:id", "portfolio.read", (c) => show(c, param(c, "id")));

  run("POST", "/plans", "portfolio.plan", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const down = await cantPlan(orgId);
    if (down) return c.json({ error: down, reason: "no-engine" }, 503);
    return c.json({ id: await store.ask(orgId, byId) }, 201);
  });

  run("POST", "/plans/:id/carry-on", "portfolio.plan", async (c) => {
    const { orgId, id: byId } = c.get("worker");
    const down = await cantPlan(orgId);
    if (down) return c.json({ error: down, reason: "no-engine" }, 503);
    await store.carryOn(orgId, param(c, "id"), byId);
    return c.body(null, 204);
  });

  run("POST", "/plans/:id/decide", "portfolio.decide", async (c) => {
    const { orgId, id: byId, name: byName } = c.get("worker");
    const id = param(c, "id");
    const { result, reasons } = check(DecideSchema, await json(c));
    if (result === "send-back") {
      await store.sendBack(orgId, id, { byId, reasons });
    } else {
      if (!fresh(c)) return stale(c);
      await store.sign(orgId, id, { byId, byName, reasons });
    }
    return show(c, id);
  });
}
