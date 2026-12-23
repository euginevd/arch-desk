/**
 * npm run evals:score [-- --final] [--runs 2] [--only case-summary,outage-map] [--model <id>]
 *
 * Scores the five AI reviewers on the test designs with a real model. It costs money: the end of the
 * run says how much. The key comes from .env or the environment.
 *
 * Without --final it leaves out the held-back designs and records nothing, for working on an agent.
 * With --final it runs every design and writes each agent's score to teams/architecture/scores.json.
 *
 * Every answer is kept in evals/results, so a run that's cut off carries on where it stopped. It
 * starts again from nothing once an agent, a rule or a design changes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FINAL_RUNS, loadDesigns, loadEvalRules, testTeam } from "../evals/src/index.ts";
import {
  anthropicModel,
  costOf,
  type Json,
  metered,
  MODELS,
} from "../packages/engine/src/index.ts";
import { missed, PASS_MARKS, SCORES, theFive } from "../teams/architecture/src/index.ts";

const { values } = parseArgs({
  options: {
    final: { type: "boolean", default: false },
    runs: { type: "string", default: String(FINAL_RUNS) },
    only: { type: "string" },
    model: { type: "string" },
    "at-once": { type: "string", default: "4" },
  },
});
const runs = Number(values.runs);
const only = values.only?.split(",");
if (values.final && (only || runs < FINAL_RUNS)) {
  console.error("A final score needs every design, at least twice.");
  process.exit(1);
}
if (values.model && !MODELS.some((each) => each.id === values.model)) {
  console.error(`${values.model} isn't on the list: ${MODELS.map((each) => each.id).join(", ")}.`);
  process.exit(1);
}
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("Set ANTHROPIC_API_KEY in .env first.");
  process.exit(1);
}

const { rules, problems } = await loadEvalRules();
if (problems.length) throw new Error(problems.join("\n"));
const designs = loadDesigns({ heldBack: values.final ? "include" : "leave-out" }).filter(
  (each) => !only || only.includes(each.slug),
);
const agents = theFive();
const modelOf = (agent: { model: string }) => values.model ?? agent.model;

const folder = fileURLToPath(new URL("../evals/results/", import.meta.url));

const spent = new Map<string, { input: number; output: number; dollars: number | null }>();
const started = Date.now();
const { all, scores } = await testTeam({
  designs,
  rules,
  runs,
  model: values.model,
  atOnce: Number(values["at-once"]),
  modelFor: (agent) =>
    metered(
      anthropicModel({
        apiKey,
        workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
        model: modelOf(agent),
      }),
      ({ model, input, output }) => {
        const was = spent.get(model) ?? { input: 0, output: 0, dollars: 0 };
        const cost = costOf(model, { input, output });
        spent.set(model, {
          input: was.input + input,
          output: was.output + output,
          dollars: was.dollars === null || cost === null ? null : was.dollars + cost,
        });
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

for (const agent of agents) {
  const { measures, notes } = all[agent.name] ?? { measures: null, notes: [] };
  if (!measures) continue;
  console.log(`\n${agent.ref} on ${modelOf(agent)}`);
  for (const mark of PASS_MARKS) {
    console.log(`  ${mark.name}: ${String(Math.round(mark.value(measures) * 100))}%`);
  }
  for (const text of missed(measures)) console.log(`  MISSED ${text}`);
  // What a held-back design tripped on stays out of sight, so nobody tunes an agent to it.
  const own = notes.filter((note) => !designs.some((d) => d.heldBack && note.startsWith(d.slug)));
  for (const note of own) console.log(`  - ${note}`);
  if (own.length < notes.length) {
    console.log(`  - and ${String(notes.length - own.length)} on held-back designs`);
  }
}

if (values.final) {
  const kept = SCORES.filter(
    (was) =>
      !scores.some(
        (now) => now.agent === was.agent && now.version === was.version && now.model === was.model,
      ),
  );
  const file = fileURLToPath(new URL("../teams/architecture/scores.json", import.meta.url));
  writeFileSync(file, `${JSON.stringify([...kept, ...scores], null, 2)}\n`);
  console.log("\nSaved to teams/architecture/scores.json.");
}

let total: number | null = 0;
for (const [model, { input, output, dollars }] of spent) {
  console.log(`\n${model}: ${String(input)} tokens in, ${String(output)} out.`);
  total = total === null || dollars === null ? null : total + dollars;
}
const minutes = String(Math.round((Date.now() - started) / 60_000));
console.log(
  total === null
    ? `There's no price for one of the models. It took ${minutes} minutes.`
    : `About US$${total.toFixed(2)}, in ${minutes} minutes.`,
);
