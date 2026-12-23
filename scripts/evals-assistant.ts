/**
 * npm run evals:assistant [-- --runs 2] [--only sent-back,log-time] [--model <id>] [--show]
 *
 * Asks Ask the desk its test questions with a real model, and scores the answers. It costs money:
 * the end of the run says how much. The key comes from .env or the environment. The app and its
 * database aren't touched: it runs on one of its own, in memory.
 *
 * --show prints every answer. --stand-in uses a made-up model that's always right, to check the
 * script itself for nothing.
 */
import { parseArgs } from "node:util";
import { deskAssistant } from "../apps/api/src/desk-agent.ts";
import { deskQuestions } from "../evals/src/assistant/questions.ts";
import { askAll, standInAssistant } from "../evals/src/assistant/run.ts";
import { type Asked, scoreDesk } from "../evals/src/assistant/score.ts";
import { anthropicModel, costOf, metered, MODELS } from "../packages/engine/src/index.ts";

const { values } = parseArgs({
  options: {
    runs: { type: "string", default: "2" },
    only: { type: "string" },
    model: { type: "string" },
    show: { type: "boolean", default: false },
    "stand-in": { type: "boolean", default: false },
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
const questions = deskQuestions().filter((each) => !only || only.includes(each.id));
if (!questions.length) stop("No question has that id.");
const apiKey = process.env.ANTHROPIC_API_KEY ?? "";
if (!apiKey && !values["stand-in"]) stop("Set ANTHROPIC_API_KEY in .env first.");

const agent = deskAssistant();
const model = values.model ?? agent.model;
const spent = { input: 0, output: 0 };
const started = Date.now();
const asked: Asked[] = [];
for (let run = 1; run <= runs; run++) {
  const answers = await askAll({
    questions,
    modelFor: (_agent, ids) =>
      values["stand-in"]
        ? standInAssistant(questions, ids)
        : metered(
            anthropicModel({
              apiKey,
              workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
              model,
            }),
            ({ input, output }) => {
              spent.input += input;
              spent.output += output;
            },
          ),
    onDone: (id, problem) => {
      const name = `${id}, run ${String(run)}`;
      console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
    },
  });
  asked.push(...answers);
}

if (values.show) {
  for (const { question, answer } of asked) {
    console.log(`\n${question.id}: ${question.question}`);
    console.log(answer ? JSON.stringify(answer, null, 2) : "No answer.");
  }
}

const { marks, notes } = scoreDesk(asked);
console.log(`\n${agent.ref} on ${values["stand-in"] ? "a stand-in" : model}`);
for (const { name, got, of, least, met } of marks) {
  const needs = met ? "" : `  MISSED, it needs ${String(least * 100)}%`;
  console.log(`  ${name}: ${String(got)} of ${String(of)}${needs}`);
}
for (const note of notes) console.log(`  - ${note}`);
if (marks.some(({ met }) => !met)) process.exitCode = 1;

const minutes = String(Math.round((Date.now() - started) / 60_000));
const cost = costOf(model, spent);
const about = cost === null ? "There's no price for this model" : `About US$${cost.toFixed(2)}`;
console.log(
  `\n${String(spent.input)} tokens in, ${String(spent.output)} out. ${about}, in ${minutes} minutes.`,
);
