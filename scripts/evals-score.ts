/**
 * npm run evals:score [-- --final] [--runs 2] [--only case-summary,outage-map] [--model <id>]
 *
 * Scores the five architects on the test designs with a real model. It costs money: the end of the
 * run says how much. The key comes from .env or the environment.
 *
 * Without --final it leaves out the held-back designs and records nothing, for working on an agent.
 * With --final it runs every design and writes each agent's score to teams/architecture/scores.json.
 *
 * Every answer is kept in evals/results, so a run that's cut off carries on where it stopped. It
 * starts again from nothing once an agent, a rule or a design changes.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  loadDesigns,
  loadEvalRules,
  type ReviewedVersion,
  runDesigns,
  scoreAll,
  theFive,
} from "../evals/src/index.ts";
import { anthropicModel, type Json, MODELS } from "../packages/engine/src/index.ts";
import {
  missed,
  PASS_MARKS,
  type Score,
  ScoreSchema,
  SCORES,
} from "../teams/architecture/src/index.ts";

/** US dollars for a million tokens in and out, from the provider's price list, December 2026. */
const PRICES: Record<string, [input: number, output: number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-6": [2, 10],
  "claude-opus-5-6": [4, 20],
};

const { values } = parseArgs({
  options: {
    final: { type: "boolean", default: false },
    runs: { type: "string", default: "2" },
    only: { type: "string" },
    model: { type: "string" },
    "at-once": { type: "string", default: "4" },
  },
});
const runs = Number(values.runs);
const only = values.only?.split(",");
if (values.final && (only || runs < 2)) {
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

const stamp = createHash("sha256")
  .update(JSON.stringify([agents.map((each) => [each.hash, modelOf(each)]), rules]))
  .digest("hex")
  .slice(0, 12);
const folder = fileURLToPath(new URL(`../evals/results/${stamp}/`, import.meta.url));
mkdirSync(folder, { recursive: true });

const spent = new Map<string, { input: number; output: number }>();
const started = Date.now();
const reviews = await runDesigns({
  designs,
  rules,
  runs,
  atOnce: Number(values["at-once"]),
  modelFor: (agent) =>
    anthropicModel({
      apiKey,
      workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
      model: modelOf(agent),
    }),
  storeFor(name) {
    const text = designs
      .flatMap((d) => d.versions.map((v) => [`${d.slug}-v${String(v.version)}`, v.text]))
      .find(([slug]) => name.startsWith(`${slug ?? ""}-run`))?.[1];
    const mark = createHash("sha256")
      .update(text ?? "")
      .digest("hex")
      .slice(0, 8);
    const file = `${folder}${name}-${mark}.json`;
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
  onRun(_step, tokens, model) {
    const was = spent.get(model) ?? { input: 0, output: 0 };
    spent.set(model, { input: was.input + tokens.input, output: was.output + tokens.output });
  },
  onDone: (name, problem) => {
    console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
  },
});

const all = scoreAll(reviews, rules);
const held = scoreAll(
  reviews.filter((each: ReviewedVersion) => each.design.heldBack),
  rules,
);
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
  const scoredOn = new Date().toISOString().slice(0, 10);
  const added = agents.flatMap((agent): Score[] => {
    const measures = all[agent.name]?.measures;
    const heldBack = held[agent.name]?.measures;
    if (!measures || !heldBack) return [];
    return [
      ScoreSchema.parse({
        agent: agent.name,
        version: agent.version,
        hash: agent.hash,
        model: modelOf(agent),
        scoredOn,
        runs,
        all: measures,
        heldBack,
        approved: null,
        humanCheck: null,
      }),
    ];
  });
  const kept = SCORES.filter(
    (was) =>
      !added.some(
        (now) => now.agent === was.agent && now.version === was.version && now.model === was.model,
      ),
  );
  const file = fileURLToPath(new URL("../teams/architecture/scores.json", import.meta.url));
  writeFileSync(file, `${JSON.stringify([...kept, ...added], null, 2)}\n`);
  console.log("\nSaved to teams/architecture/scores.json.");
}

let dollars = 0;
for (const [model, { input, output }] of spent) {
  const [per, perOut] = PRICES[model] ?? [0, 0];
  dollars += (input * per + output * perOut) / 1e6;
  console.log(`\n${model}: ${String(input)} tokens in, ${String(output)} out.`);
}
console.log(
  `About US$${dollars.toFixed(2)}, in ${String(Math.round((Date.now() - started) / 60_000))} minutes.`,
);
