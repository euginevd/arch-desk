/**
 * npm run evals:go-live [-- --runs 2] [--only shop-orders] [--held] [--model <id>] [--save <file>]
 *                             [--on api-key|plan]
 *
 * Runs whole go-live reviews of made-up systems with a real model, and scores the three analysts.
 * The systems under test are the local stand-ins, so nothing leaves this computer but the model's
 * calls. It costs money on an API key, and none on your own Claude plan: --on says which, as in
 * evals:score.
 *
 * --held adds the system that's kept back. Never change an analyst to pass it. --save keeps
 * everything they said, for a person to read.
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { GO_LIVE_CASES } from "../evals/src/go-live/cases.ts";
import { goLiveReviews } from "../evals/src/go-live/run.ts";
import { scoreGoLive } from "../evals/src/go-live/score.ts";
import { costOf, metered, MODELS } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    runs: { type: "string", default: "2" },
    only: { type: "string" },
    held: { type: "boolean", default: false },
    model: { type: "string" },
    on: { type: "string" },
    save: { type: "string" },
  },
});
const stop = (why: string) => {
  console.error(why);
  process.exit(1);
};
const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) stop("--runs takes a whole number, 1 or more.");
if (values.model && !MODELS.some((each) => each.id === values.model)) {
  stop(`${values.model} isn't on the list: ${MODELS.map((each) => each.id).join(", ")}.`);
}
const only = values.only?.split(",");
const cases = GO_LIVE_CASES.filter(({ id, held }) =>
  only ? only.includes(id) : values.held || !held,
);
if (!cases.length) stop("Nothing has that id.");

const source = modelSource(values.on);
const models = new Set<string>();
const agents = new Set<string>();
const spent = { input: 0, output: 0 };
const started = Date.now();
const all = await goLiveReviews({
  ...{ cases, runs },
  modelFor: (agent) => {
    const model = values.model ?? agent.model;
    models.add(model);
    agents.add(`${agent.name}@${agent.version}`);
    return metered(source.reach(model), ({ input, output }) => {
      spent.input += input;
      spent.output += output;
    });
  },
  onDone: ({ asked, problems }) => {
    console.log(problems.length ? `✗ ${asked.id}: ${problems.join(" ")}` : `✓ ${asked.id}`);
  },
});
if (values.save) writeFileSync(values.save, JSON.stringify(all, null, 1));

const { marks, notes } = scoreGoLive(all);
console.log(`\n${[...agents].join(", ")} on ${[...models].join(", ")}`);
for (const agent of new Set(marks.map((each) => each.agent))) {
  console.log(agent);
  for (const { name, got, of, least, met } of marks.filter((each) => each.agent === agent)) {
    const needs = met ? "" : `  MISSED, it needs ${String(least * 100)}%`;
    console.log(`  ${name}: ${String(got)} of ${String(of)}${needs}`);
  }
}
for (const note of notes) console.log(`  - ${note}`);
if (marks.some(({ met }) => !met)) process.exitCode = 1;

const minutes = String(Math.round((Date.now() - started) / 60_000));
console.log(
  `\n${String(spent.input)} tokens in, ${String(spent.output)} out, in ${minutes} minutes. ${source.cost(costOf([...models][0] ?? "", spent))}`,
);
