import { createHash } from "node:crypto";
import { type Score, ScoreSchema, theFive } from "@arch-desk/architecture";
import type { Json, StepStore } from "@arch-desk/engine";
import type { Rule } from "@arch-desk/schemas";
import { type RunOptions, runDesigns } from "./run.ts";
import { type AgentScore, scoreAll } from "./score.ts";

// One accuracy test of the five architects, from the designs to the scores on record. The script
// and the app's "Test this model" both run this, so their scores count alike.

/** Times each design is reviewed for a score that counts. Once can't show the same result again. */
export const FINAL_RUNS = 2;

export interface TeamTestOptions extends Omit<RunOptions, "storeFor"> {
  /** The model all five run on. Without one, each runs on the model in its own file. */
  model?: string;
  /** On someone's own Claude plan. The scores say so, and its answers are kept apart. */
  via?: "plan";
  /** Where one review's answers are kept. The key changes when an agent, a rule or a design does. */
  answers: (key: string) => {
    load: () => Promise<Record<string, Json>>;
    save: StepStore["save"];
  };
}

export interface TeamTest {
  /** Each agent's score on every design, by name. */
  all: Record<string, AgentScore>;
  /** The held-back designs by themselves. */
  heldBack: Record<string, AgentScore>;
  /** What goes on record. */
  scores: Score[];
}

const short = (value: string, length: number) =>
  createHash("sha256").update(value).digest("hex").slice(0, length);

/** How many reviews a test of these designs runs. Each version of a design is one. */
export const reviewsIn = (designs: RunOptions["designs"], runs: number): number =>
  designs.reduce((sum, design) => sum + design.versions.length, 0) * runs;

/** Changes when an agent, its model or a rule does, so an old answer is never taken for a new one. */
export const stampOf = (rules: readonly Rule[], model?: string): string =>
  short(JSON.stringify([theFive().map((each) => [each.hash, model ?? each.model]), rules]), 12);

/** Runs the test and works out every score. Throws when a review didn't finish. */
export async function testTeam(opts: TeamTestOptions): Promise<TeamTest> {
  const { answers, model, via, ...run } = opts;
  const stamp = `${via ? `${via}-` : ""}${stampOf(run.rules, model)}`;
  const reviews = await runDesigns({
    ...run,
    storeFor: (name, text) => answers(`${stamp}/${name}-${short(text, 8)}`),
  });
  const all = scoreAll(reviews, run.rules);
  const heldBack = scoreAll(
    reviews.filter((each) => each.design.heldBack),
    run.rules,
  );
  const scoredOn = new Date().toISOString().slice(0, 10);
  const scores = theFive().map((agent) =>
    ScoreSchema.parse({
      agent: agent.name,
      ...(via && { via }),
      version: agent.version,
      hash: agent.hash,
      model: model ?? agent.model,
      scoredOn,
      designs: run.designs.length,
      runs: run.runs,
      all: all[agent.name]?.measures,
      heldBack: heldBack[agent.name]?.measures,
      approved: null,
      humanCheck: null,
    }),
  );
  return { all, heldBack, scores };
}
