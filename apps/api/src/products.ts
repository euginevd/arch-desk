import { agentCalled, modelIdFor } from "@arch-desk/engine";
import { agentScore, allScores, titleOf } from "./accuracy.ts";
import { JOBS, NOTES } from "./catalogue.ts";
import type { Db } from "./db.ts";
import type { Feature } from "./features.ts";
import { modelChoice } from "./model-choice.ts";

// What the Features page says about the agents a feature runs. Whether it's switched on says nothing
// about whether they're ready, so the two are worked out apart. Ready is only ever what was evaluated.

/** The features that start a run of several agents, so switching one off can stop work. */
const RUNS = ["architecture-team", "assurance-team", "portfolio-team"] as const;
type Runs = (typeof RUNS)[number];

export interface TeamView {
  id: Feature;
  note: string | null;
  agents: { name: string; title: string; does: string }[];
  /** How many were evaluated on the model they're set to use. */
  evaluated: { got: number; of: number };
  /** Its work that's waiting or running now, which switching it off would touch. */
  active: number;
}

export async function teamViews(db: Db, orgId: string): Promise<TeamView[]> {
  const [choice, scores, active] = await Promise.all([
    modelChoice(db, orgId),
    allScores(db, orgId),
    db.query<Record<Runs, number>>(
      `SELECT (SELECT count(*)::int FROM design_reviews
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "architecture-team",
              (SELECT count(*)::int FROM reviews
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "assurance-team",
              (SELECT count(*)::int FROM portfolio_plans
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "portfolio-team"`,
      [orgId],
    ),
  ]);
  return RUNS.map((id) => {
    const own = JOBS.filter((each) => each.feature === id);
    const evaluated = own.filter(({ name }) => {
      const agent = agentCalled(name);
      return agentScore(agent, modelIdFor(agent, choice), scores);
    });
    return {
      ...{ id, note: NOTES[id] ?? null },
      agents: own.map(({ name, does }) => ({ name, title: titleOf(name), does })),
      evaluated: { got: evaluated.length, of: own.length },
      active: active.rows[0]?.[id] ?? 0,
    };
  });
}
