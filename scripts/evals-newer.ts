/**
 * npm run evals:newer -- --agent helper|adviser|case-writer|threats|planner|builder|verifier|
 *                           gatekeeper [--runs 2] [--only too-small]
 *                           [--held] [--at-once 4] [--save <file>] [--again <file>] [--model <id>]
 *                           [--on api-key|plan]
 *
 * Scores one of the newer agents, on made-up work, with a real model: the three that work on requests,
 * the one that writes threat models, and the four of Software Factory. It costs
 * money on an API key, and none on your own Claude plan: --on says which, as in evals:score.
 *
 * --held adds the cases that are kept back. Never change an agent to pass those. --save keeps each
 * answer as it comes, so a run that stops loses nothing. --again marks a saved file again, for
 * nothing. For the builder and the verifier it also runs what they wrote again.
 *
 * --prove shows that the apps the last four are marked with are fair. It uses no model.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { addUp, type Mark, type Result } from "../evals/src/marks.ts";
import { APPS, PLANS, REVIEWS, WRITES } from "../evals/src/factory/cases.ts";
import {
  judgeCode,
  judgeTests,
  provesItself,
  runBuilder,
  runPlan,
  runReview,
  runVerifier,
} from "../evals/src/factory/run.ts";
import {
  BUILDER_MARKS,
  PLAN_MARKS,
  REVIEW_MARKS,
  VERIFIER_MARKS,
} from "../evals/src/factory/score.ts";
import { ADVICE, DRAFTS, TALKS } from "../evals/src/requests/cases.ts";
import { runAdvice, runDraft, runEach, runTalk } from "../evals/src/requests/run.ts";
import { ADVICE_MARKS, DRAFT_MARKS, TALK_MARKS } from "../evals/src/requests/score.ts";
import { runThreats, threatCases } from "../evals/src/threats/run.ts";
import { THREAT_MARKS } from "../evals/src/threats/score.ts";
import { agentCalled, costOf, type LanguageModel, metered } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    agent: { type: "string" },
    runs: { type: "string", default: "2" },
    only: { type: "string" },
    held: { type: "boolean", default: false },
    "at-once": { type: "string", default: "4" },
    save: { type: "string" },
    again: { type: "string" },
    model: { type: "string" },
    on: { type: "string" },
    prove: { type: "boolean", default: false },
  },
});
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
const runs = Number(values.runs);
if (!Number.isInteger(runs) || runs < 1) stop("--runs takes a whole number, 1 or more.");

async function score<C extends { id: string; held?: boolean }, M>(
  name: string,
  all: readonly C[],
  ask: (each: C, on: { model: LanguageModel }) => Promise<M>,
  marks: readonly Mark<C, M>[],
  /** Null when the agent gave an answer. */
  problemIn: (made: M) => string | null,
  /** Runs a saved answer again, for an agent whose answers are run. */
  judge?: (asked: C, made: M) => Promise<M>,
) {
  const agent = agentCalled(name);
  const results: Result<C, M>[] = [];
  let cost = "";
  if (values.again) {
    for (const line of readFileSync(values.again, "utf8").split("\n").filter(Boolean)) {
      const { id, made, problem } = JSON.parse(line) as { id: string; made: M; problem: string };
      const asked = all.find((each) => each.id === id);
      if (asked)
        results.push({ asked, made: made && judge ? await judge(asked, made) : made, problem });
    }
  } else {
    const only = values.only?.split(",");
    const picked = all.filter(({ id, held }) => (only ? only.includes(id) : values.held || !held));
    if (!picked.length) stop("Nothing has that id.");
    const source = modelSource(values.on);
    const model = values.model ?? agent.model;
    const spent = { input: 0, output: 0 };
    const started = Date.now();
    await runEach(
      Array.from({ length: runs }, () => picked).flat(),
      (each) =>
        ask(each, {
          model: metered(source.reach(model), ({ input, output }) => {
            spent.input += input;
            spent.output += output;
          }),
        }),
      (asked, came, threw) => {
        const problem = threw ?? (came && problemIn(came));
        const made = problem ? null : came;
        results.push({ asked, made, problem });
        if (values.save) {
          appendFileSync(values.save, `${JSON.stringify({ id: asked.id, made, problem })}\n`);
        }
        console.log(problem ? `✗ ${asked.id}: ${problem}` : `✓ ${asked.id}`);
      },
      Number(values["at-once"]),
    );
    const minutes = String(Math.round((Date.now() - started) / 60_000));
    cost = `\n${String(spent.input)} tokens in, ${String(spent.output)} out, in ${minutes} minutes. ${source.cost(costOf(model, spent))}`;
  }
  const { marks: got, notes } = addUp(results, marks);
  console.log(`\n${agent.ref} on ${values.model ?? agent.model}`);
  for (const each of got) {
    const needs = each.met ? "" : `  MISSED, it needs ${String(each.least * 100)}%`;
    console.log(`  ${each.name}: ${String(each.got)} of ${String(each.of)}${needs}`);
  }
  for (const note of notes) console.log(`  - ${note}`);
  if (got.some(({ met }) => !met)) process.exitCode = 1;
  console.log(cost);
}

if (values.prove) {
  const wrong = await provesItself(APPS);
  console.log(
    wrong.join("\n") || "Every check passes on the apps that work, and notices each break.",
  );
  process.exit(wrong.length ? 1 : 0);
}

const problemOf = (made: { problem: string | null }) => made.problem;

// A talk that stopped part way still has the turns before it, and its own mark for that.
if (values.agent === "helper") {
  await score("request-helper", TALKS, runTalk, TALK_MARKS, (made) =>
    made.turns.length ? null : made.problem,
  );
} else if (values.agent === "adviser" || values.agent === "case-writer") {
  const problemIn = (made: { problem: string | null }) => made.problem;
  if (values.agent === "adviser") {
    await score(
      ...(["request-adviser", ADVICE, runAdvice] as const),
      ADVICE_MARKS.map((each) => ({
        ...each,
        of: (asked, { answer }) => (answer ? each.of(asked, answer) : 0),
        wrong: (asked, { answer }) => (answer ? each.wrong(asked, answer) : []),
      })),
      problemIn,
    );
  } else {
    await score(
      ...(["case-writer", DRAFTS, runDraft] as const),
      DRAFT_MARKS.map((each) => ({
        ...each,
        of: (asked, { answer }) => (answer ? each.of(asked, answer) : 0),
        wrong: (asked, { answer }) => (answer ? each.wrong(asked, answer) : []),
      })),
      problemIn,
    );
  }
} else if (values.agent === "threats") {
  const problemIn = (made: { problem: string | null }) => made.problem;
  await score("threat-analyst", threatCases(), runThreats, THREAT_MARKS, problemIn);
} else if (values.agent === "planner") {
  await score("planner", PLANS, runPlan, PLAN_MARKS, problemOf);
} else if (values.agent === "builder") {
  await score("builder", WRITES, runBuilder, BUILDER_MARKS, problemOf, async (asked, made) =>
    made.answer ? judgeCode(asked, made.answer) : made,
  );
} else if (values.agent === "verifier") {
  await score("verifier", WRITES, runVerifier, VERIFIER_MARKS, problemOf, async (asked, made) =>
    made.answer ? judgeTests(asked, made.answer) : made,
  );
} else if (values.agent === "gatekeeper") {
  await score("gatekeeper", REVIEWS, runReview, REVIEW_MARKS, problemOf);
} else {
  stop(
    "--agent takes helper, adviser, case-writer, threats, planner, builder, verifier or gatekeeper.",
  );
}
