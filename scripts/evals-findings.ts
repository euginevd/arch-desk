/**
 * npm run evals:findings [-- --runs 2] [--only mark-it-fixed] [--held] [--model <id>] [--show]
 *                              [--on api-key|plan]
 *
 * Asks the reviewers about findings in the test designs with a real model, the way someone does on a
 * finding's page, and scores the answers. It costs money on an API key, and none on your own Claude
 * plan: --on says which, as in evals:score.
 *
 * --held adds the ones that are kept back. Never change a reviewer to pass those.
 */
import { parseArgs } from "node:util";
import { FINDING_CASES } from "../evals/src/finding-questions/cases.ts";
import { type AskedFinding, askReviewers } from "../evals/src/finding-questions/run.ts";
import { scoreFindingAnswers } from "../evals/src/finding-questions/score.ts";
import { costOf, metered, MODELS } from "../packages/engine/src/index.ts";
import { architect, ARCHITECTS } from "../packages/architecture/src/index.ts";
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
const cases = FINDING_CASES.filter(({ id, held }) =>
  only ? only.includes(id) : values.held || !held,
);
if (!cases.length) stop("Nothing has that id.");

const source = modelSource(values.on);
const reviewers = ARCHITECTS.map((each) => architect(each));
const models = new Set<string>();
const spent = { input: 0, output: 0 };
const started = Date.now();
const all: AskedFinding[] = [];
for (let run = 1; run <= runs; run++) {
  const made = await askReviewers({
    cases,
    modelFor: (agent) => {
      const model = values.model ?? agent.model;
      models.add(model);
      return metered(source.reach(model), ({ input, output }) => {
        spent.input += input;
        spent.output += output;
      });
    },
    onDone: (id, problem) => {
      const name = `${id}, run ${String(run)}`;
      console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
    },
  });
  all.push(...made);
}
if (values.show) {
  for (const { asked, answer } of all) console.log(`\n${asked.id}\n${answer ?? "No answer."}`);
}

const { marks, notes } = scoreFindingAnswers(all);
console.log(`\n${reviewers.map((each) => each.ref).join(", ")} on ${[...models].join(", ")}`);
for (const { name, got, of, least, met } of marks) {
  const needs = met ? "" : `  MISSED, it needs ${String(least * 100)}%`;
  console.log(`  ${name}: ${String(got)} of ${String(of)}${needs}`);
}
for (const note of notes) console.log(`  - ${note}`);
if (marks.some(({ met }) => !met)) process.exitCode = 1;

const minutes = String(Math.round((Date.now() - started) / 60_000));
console.log(
  `\n${String(spent.input)} tokens in, ${String(spent.output)} out, in ${minutes} minutes. ${source.cost(costOf([...models][0] ?? "", spent))}`,
);
