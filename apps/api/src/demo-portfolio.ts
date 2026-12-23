import { CHECKERS, draftFrom, findingsFrom, planner, ROADMAP } from "@arch-desk/portfolio";
import type { Task } from "@arch-desk/schemas";
import { setFeature } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { DEMO_RULES, DEMO_RULES_SOURCE, OLD_RULES_SOURCE } from "./demo-data.ts";
import { demoSystems, type PlannersSaid, theLastPlan, thePlan } from "./demo-portfolio-data.ts";
import { sha256 } from "./designs.ts";
import { cancel } from "./jobs.ts";
import { planInput, portfolio, PORTFOLIO_PLAN } from "./portfolio.ts";
import { rules } from "./rules.ts";
import { DEMO_ORG } from "./seed.ts";

// The demo's portfolio: a made-up list of systems, one plan that's signed and one waiting. It's
// loaded by itself, so a demo that started before there was a Portfolio Team gets it too.

const NO_MODEL = "Made up for the demo";
const ORG = DEMO_ORG.id;
const [ALEX, PRIYA, MEI, JORDAN] = ["p-alex", "p-priya", "p-mei", "p-jordan"] as const;

/**
 * Loads it once. It answers false when it's there already, when someone it needs has been removed,
 * or when people connected rules of their own: then the list is theirs, and nothing is added to it.
 * It needs the demo's designs, which bring the made-up rules.
 */
export async function loadDemoPortfolio(db: Db): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Held, so two servers starting together load it once.
    await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [ORG]);
    const { rows: before } = await tx.query(
      "SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'demo.load-plan'",
      [ORG],
    );
    const { rows: known } = await tx.query<{ id: string; name: string }>(
      `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id AND r.org_id = $1
        WHERE p.id = ANY($2::text[]) GROUP BY p.id`,
      [ORG, [ALEX, PRIYA, MEI, JORDAN]],
    );
    const inUse = await rules(tx).inUse(ORG);
    if (before.length || known.length < 4) return false;
    if (!inUse || ![DEMO_RULES_SOURCE.repo, OLD_RULES_SOURCE].includes(inUse.version.source)) {
      return false;
    }
    // Someone may have made plans already. Theirs stay as they are.
    if ((await portfolio(tx).list(ORG)).length) return false;
    await tx.query("INSERT INTO audit_log (org_id, action) VALUES ($1, 'demo.load-plan')", [ORG]);

    // A saved version never changes, so the list comes in a new one, with the same rules.
    const source = { ...DEMO_RULES_SOURCE, repo: inUse.version.source, installationId: null };
    const list = { systems: demoSystems(), problems: [] };
    const commit = sha256(JSON.stringify([DEMO_RULES, list])).slice(0, 40);
    const after = (await rules(tx).latest(ORG))?.number ?? 0;
    const loaded = { rules: inUse.rules, problems: [], list };
    const number = await rules(tx).save(ORG, source, commit, after, loaded, MEI);
    await rules(tx).publish(ORG, number, MEI);

    // Whoever switched the team on or off has decided. Otherwise the demo shows it.
    const { rows: switched } = await tx.query(
      `SELECT 1 FROM audit_log WHERE org_id = $1 AND action = 'module.switch'
          AND detail->>'feature' = 'portfolio-team' LIMIT 1`,
      [ORG],
    );
    if (!switched.length) {
      await setFeature(tx, { orgId: ORG, feature: "portfolio-team", on: true, byId: JORDAN });
    }

    const signed = await drafted(tx, theLastPlan, PRIYA);
    await portfolio(tx).sign(ORG, signed, {
      byId: PRIYA,
      byName: known.find((each) => each.id === PRIYA)?.name ?? PRIYA,
      reasons: "The phones and the shared login can't wait. The rest needs a fuller plan.",
    });
    await drafted(tx, thePlan, ALEX);
    return true;
  });
}

/** Asks for a plan as the app does, and hands in what's made up above in place of the planners. */
async function drafted(
  tx: Db,
  said: (systems: Awaited<ReturnType<typeof planInput>>["systems"]) => PlannersSaid,
  askedBy: string,
): Promise<string> {
  const store = portfolio(tx);
  const id = await store.ask(ORG, askedBy);
  // No engine ever sees it waiting, because it's all in one transaction.
  await cancel(tx, { kind: PORTFOLIO_PLAN, ref: id });
  const plan = await store.plan(ORG, id);
  if (!plan) throw new Error("The demo's plan wasn't saved");
  const input = await planInput(tx, plan);
  const { application, technology, cost, roadmap, join } = said(input.systems);
  const ref = (name: Parameters<typeof planner>[0]) => planner(name).ref;
  const checks = {
    application: { agent: ref("application-planner"), answer: application },
    technology: { agent: ref("technology-planner"), answer: technology },
    cost: { agent: ref("cost-planner"), answer: cost },
  };
  const at = new Date().toISOString();
  const draft = draftFrom({
    input,
    checks,
    findings: findingsFrom(checks, input),
    roadmap,
    join,
    draftedBy: ref("lead-planner"),
    at,
  });
  const tasks = (["scope", ...CHECKERS, ROADMAP, "draft"] as const).map((step): Task => ({
    step,
    agent: ref(step === "scope" || step === "draft" ? "lead-planner" : step),
    model: NO_MODEL,
    status: "done",
    attempts: 1,
    startedAt: at,
    finishedAt: at,
    tokens: 0,
    problem: null,
  }));
  await store.draft(ORG, id, draft, tasks);
  return id;
}
