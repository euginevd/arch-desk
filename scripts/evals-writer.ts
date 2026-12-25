/**
 * npm run evals:writer [-- --runs 2] [--only first-words,put-right] [--held] [--model <id>] [--show]
 *                            [--on api-key|plan]
 *
 * Has the design writer behind Draft my design write from made-up answers and documents with a real
 * model, and scores what it wrote. It costs money on an API key, and none on your own Claude plan:
 * --on says which, as in evals:score.
 *
 * --held adds the ones that are kept back. Never change the writer to pass those.
 */
import { parseArgs } from "node:util";
import { designWriter } from "../apps/api/src/draft-writer.ts";
import { WRITER_CASES } from "../evals/src/writer/cases.ts";
import { writeAll } from "../evals/src/writer/run.ts";
import { type Marked, scoreWriter } from "../evals/src/writer/score.ts";
import { costOf, metered, MODELS } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    runs: { type: "string", default: "2" },
    only: { type: "string" },
    held: { type: "boolean", default: false },
    model: { type: "string" },
    on: { type: "string" },
    show: { type: "boolean", default: false },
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
const cases = WRITER_CASES.filter(({ id, held }) =>
  only ? only.includes(id) : values.held || !held,
);
if (!cases.length) stop("Nothing has that id.");

const source = modelSource(values.on);
const model = values.model ?? designWriter().model;
const spent = { input: 0, output: 0 };
const started = Date.now();
const all: Marked[] = [];
for (let run = 1; run <= runs; run++) {
  const made = await writeAll({
    cases,
    modelFor: () =>
      metered(source.reach(model), ({ input, output }) => {
        spent.input += input;
        spent.output += output;
      }),
    onDone: (id, problem) => {
      const name = `${id}, run ${String(run)}`;
      console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
    },
  });
  all.push(...made);
}
if (values.show) {
  for (const { asked, made } of all) console.log(`\n${asked.id}\n${JSON.stringify(made, null, 2)}`);
}

const { marks, notes } = scoreWriter(all);
console.log(`\n${designWriter().ref} on ${model}`);
for (const { name, got, of, least, met } of marks) {
  const needs = met ? "" : `  MISSED, it needs ${String(least * 100)}%`;
  console.log(`  ${name}: ${String(got)} of ${String(of)}${needs}`);
}
for (const note of notes) console.log(`  - ${note}`);
if (marks.some(({ met }) => !met)) process.exitCode = 1;

const minutes = String(Math.round((Date.now() - started) / 60_000));
console.log(
  `\n${String(spent.input)} tokens in, ${String(spent.output)} out, in ${minutes} minutes. ${source.cost(costOf(model, spent))}`,
);
