/**
 * npm run evals:plans [-- --final] [--runs 2] [--only library-group] [--model <id>]
 *
 * Scores the five planners on the made-up lists of systems with a real model. It costs money: the
 * end of the run says how much. The key comes from .env or the environment.
 *
 * Without --final it leaves out the held-back list and records nothing. With --final it runs every
 * list and writes each planner's score to teams/portfolio/scores.json. Every answer is kept in
 * evals/results, so a run that's cut off carries on where it stopped.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FINAL_RUNS, loadEvalRules, loadLists, testPlanners } from "../evals/src/index.ts";
import {
  anthropicModel,
  costOf,
  type Json,
  metered,
  MODELS,
} from "../packages/engine/src/index.ts";
import { missed, PASS_MARKS } from "../teams/architecture/src/index.ts";
import { PLANNER_SCORES, thePlanners } from "../teams/portfolio/src/index.ts";

const { values } = parseArgs({
  options: {
    final: { type: "boolean", default: false },
    runs: { type: "string", default: String(FINAL_RUNS) },
    only: { type: "string" },
    model: { type: "string" },
    "at-once": { type: "string", default: "2" },
  },
});
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
const runs = Number(values.runs);
const only = values.only?.split(",");
if (values.final && (only || runs < FINAL_RUNS)) {
  stop("A final score needs every list, at least twice.");
}
if (values.model && !MODELS.some((each) => each.id === values.model)) {
  stop(`${values.model} isn't on the list: ${MODELS.map((each) => each.id).join(", ")}.`);
}
const apiKey = process.env.ANTHROPIC_API_KEY ?? stop("Set ANTHROPIC_API_KEY in .env first.");
const { rules, problems } = await loadEvalRules();
if (problems.length) throw new Error(problems.join("\n"));
const lists = (await loadLists({ heldBack: values.final ? "include" : "leave-out" })).filter(
  (each) => !only || only.includes(each.slug),
);
const folder = fileURLToPath(new URL("../evals/results/", import.meta.url));
let dollars: number | null = 0;

const { all, scores } = await testPlanners({
  lists,
  rules,
  runs,
  model: values.model,
  atOnce: Number(values["at-once"]),
  modelFor: (agent) =>
    metered(
      anthropicModel({
        apiKey,
        workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
        model: values.model ?? agent.model,
      }),
      ({ model, input, output }) => {
        const cost = costOf(model, { input, output });
        dollars = dollars === null || cost === null ? null : dollars + cost;
      },
    ),
  answers(key) {
    const file = `${folder}${key}.json`;
    mkdirSync(dirname(file), { recursive: true });
    const steps = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as Record<
      string,
      Json
    >;
    return {
      load: () => Promise.resolve(steps),
      save: (step, result) => {
        steps[step] = result;
        writeFileSync(file, JSON.stringify(steps, null, 2));
        return Promise.resolve();
      },
    };
  },
  onDone: (name, problem) => {
    console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
  },
});

for (const agent of thePlanners()) {
  const score = all[agent.name];
  if (!score) continue;
  console.log(`\n${agent.ref} on ${values.model ?? agent.model}`);
  for (const each of PASS_MARKS) {
    console.log(`  ${each.name}: ${String(Math.round(each.value(score.measures) * 100))}%`);
  }
  for (const text of missed(score.measures)) console.log(`  MISSED ${text}`);
  // What the held-back list tripped on stays out of sight, so nobody tunes a planner to it.
  const own = score.notes.filter(
    (note) => !lists.some((list) => list.heldBack && note.startsWith(list.slug)),
  );
  for (const note of own) console.log(`  - ${note}`);
  if (own.length < score.notes.length) {
    console.log(`  - and ${String(score.notes.length - own.length)} on the held-back list`);
  }
}

if (values.final) {
  const kept = PLANNER_SCORES.filter(
    (was) =>
      !scores.some(
        (now) => now.agent === was.agent && now.version === was.version && now.model === was.model,
      ),
  );
  const file = fileURLToPath(new URL("../teams/portfolio/scores.json", import.meta.url));
  writeFileSync(file, `${JSON.stringify([...kept, ...scores], null, 2)}\n`);
  console.log("\nSaved to teams/portfolio/scores.json.");
}
console.log(
  dollars === null
    ? "\nThere's no price for one of the models."
    : `\nAbout US$${dollars.toFixed(2)}.`,
);
