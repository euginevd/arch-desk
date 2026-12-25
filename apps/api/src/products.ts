import { theAnalysts } from "@arch-desk/assurance";
import { theFive } from "@arch-desk/architecture";
import { modelIdFor } from "@arch-desk/engine";
import { thePlanners } from "@arch-desk/portfolio";
import { agentScore, allScores } from "./accuracy.ts";
import { TEAMS } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { modelChoice } from "./model-choice.ts";

// What the Features page says about each team. Whether a team is switched on says nothing about whether it's ready,
// so the two are worked out apart. Ready is only ever what's built and what was evaluated.

type TeamId = (typeof TEAMS)[number]["feature"];

export interface TeamView {
  id: TeamId;
  note: string | null;
  agents: { name: string; does: string; planned: boolean }[];
  /** How many of its agents are built. */
  built: { got: number; of: number };
  /** How many of the built ones were evaluated on the model they're set to use. */
  evaluated: { got: number; of: number };
  /** Its work that's waiting or running now, which switching it off would touch. */
  active: number;
}

export async function teamViews(db: Db, orgId: string): Promise<TeamView[]> {
  const [choice, scores, active] = await Promise.all([
    modelChoice(db, orgId),
    allScores(db, orgId),
    db.query<Record<TeamId, number>>(
      `SELECT (SELECT count(*)::int FROM design_reviews
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "architecture-team",
              (SELECT count(*)::int FROM reviews
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "assurance-team",
              (SELECT count(*)::int FROM portfolio_plans
                WHERE org_id = $1 AND status IN ('queued', 'running')) AS "portfolio-team"`,
      [orgId],
    ),
  ]);
  // Nobody has evaluated an analyst, so there's no score to look for.
  const evaluated: Record<TeamId, number> = {
    "architecture-team": theFive().filter((each) =>
      agentScore(each, modelIdFor(each, choice), scores),
    ).length,
    "assurance-team": 0,
    "portfolio-team": thePlanners().filter((each) => agentScore(each, each.model, scores)).length,
  };
  const built: Record<TeamId, number> = {
    "architecture-team": theFive().length,
    "assurance-team": theAnalysts().length,
    "portfolio-team": thePlanners().length,
  };
  return TEAMS.map(({ feature, agents, note }) => ({
    ...{ id: feature, note },
    agents: agents.map((each) => ({ ...each, planned: each.planned ?? false })),
    built: { got: built[feature], of: agents.length },
    evaluated: { got: evaluated[feature], of: built[feature] },
    active: active.rows[0]?.[feature] ?? 0,
  }));
}
