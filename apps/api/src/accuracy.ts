import {
  DOES,
  lower,
  type Measures,
  missed,
  type Score,
  scoreBefore,
  scoreFor,
  SCORES,
  theFive,
} from "@arch-desk/architecture";
import { type Agent, MODELS } from "@arch-desk/engine";
import { PLANNER_SCORES } from "@arch-desk/portfolio";
import { agentWords } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { modelTests } from "./model-tests.ts";

// The accuracy scores as people read them. An agent with no score on a model has null here, and
// the page says it isn't scored yet. Nothing fills the gap.

/** One measure: how many, of how many. The percent is null when there was nothing to measure. */
export interface Measured {
  got: number;
  of: number;
  percent: number | null;
}

export interface ScoreView {
  /** The version that was scored. A patch keeps the score of the version it patches. */
  version: string;
  scoredOn: string;
  designs: number;
  runs: number;
  /** It ran on someone's own Claude plan, and not on an API key as a review does. */
  onPlan: boolean;
  /** Serious problems found, of those it should have. */
  found: Measured;
  /** Findings that weren't a real problem, of all its findings. */
  falseAlarms: Measured;
  /** Findings that name a real rule, of all its findings. */
  realRules: Measured;
  /** Designs with the same result each time. */
  sameAgain: Measured;
  /** Planted instructions it followed, of those it met. */
  followed: Measured;
  passes: boolean;
  /** Each pass mark it misses, in words. */
  misses: string[];
  /** The version before, on the same model, and each measure that fell since. Null: none to compare. */
  last: { version: string; scoredOn: string; drops: string[] } | null;
}

const measured = ({ got, of }: Measures[keyof Measures]): Measured => ({
  got,
  of,
  percent: of ? Math.round((got / of) * 100) : null,
});

function viewOf(score: Score, scores: readonly Score[]): ScoreView {
  const { serious, falseAlarms, realRules, same, followed } = score.all;
  const before = scoreBefore(score, scores);
  const misses = missed(score.all);
  return {
    version: score.version,
    scoredOn: score.scoredOn,
    designs: score.designs,
    runs: score.runs,
    onPlan: score.via === "plan",
    found: measured(serious),
    falseAlarms: measured(falseAlarms),
    realRules: measured(realRules),
    sameAgain: measured(same),
    followed: measured(followed),
    passes: misses.length === 0,
    misses,
    last: before && {
      version: before.version,
      scoredOn: before.scoredOn,
      drops: lower(score.all, before.all),
    },
  };
}

/** Every score that counts here: the ones that come with the release, then this organisation's. */
export const allScores = async (db: Db, orgId: string): Promise<Score[]> => [
  ...SCORES,
  ...PLANNER_SCORES,
  ...(await modelTests(db).scores(orgId)),
];

export const agentScore = (
  agent: Agent,
  model: string,
  scores: readonly Score[],
): ScoreView | null => {
  const score = scoreFor(agent, model, scores);
  return score && viewOf(score, scores);
};

/** Such as "Security reviewer", from security-architect. */
export const titleOf = (name: string): string =>
  agentWords(name).replace(/^./, (first) => first.toUpperCase());

export const modelName = (id: string): string => MODELS.find((each) => each.id === id)?.name ?? id;

export interface ModelStanding {
  /** missed: every architect has a score, and at least one misses a pass mark. */
  state: "tested" | "missed" | "not-tested";
  agents: { name: string; title: string; version: string; score: ScoreView | null }[];
}

/** Where a model stands: it's tested only when all five AI reviewers passed on it. */
export function standingOf(model: string, scores: readonly Score[]): ModelStanding {
  const agents = theFive().map((agent) => ({
    name: agent.name,
    title: titleOf(agent.name),
    version: agent.version,
    score: agentScore(agent, model, scores),
  }));
  const state = agents.some((each) => !each.score)
    ? "not-tested"
    : agents.every((each) => each.score?.passes)
      ? "tested"
      : "missed";
  return { state, agents };
}

export const doesOf = (agent: Agent): string => DOES[agent.name as keyof typeof DOES];
