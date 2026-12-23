/**
 * npm run eval [-- <card id>]   (default: reviewer; also design-reviewer)
 *
 * Runs a card's eval set with the real model and records the result for that card's version
 * in evals.json. Needs ANTHROPIC_API_KEY (and ANTHROPIC_WORKSPACE_ID if the key is scoped to a
 * workspace); REVIEW_MODEL picks the model. The fixtures are the stub, so no target is needed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { anthropicModel } from "@arch-desk/engine";
import { REVIEW_MODEL } from "../reviewer.ts";
import { cardContent } from "./card.ts";
import { EVALS, runEvals } from "./evals.ts";
import type { EvalFile } from "./index.ts";
import { METHOD } from "./index.ts";
import { fingerprint } from "./lock-check.ts";

const id = process.argv[2] ?? "reviewer";
const card = METHOD.cards.find((each) => each.id === id);
if (!card)
  throw new Error(`No card ${id}. Cards: ${METHOD.cards.map((each) => each.id).join(", ")}`);

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) throw new Error("Set ANTHROPIC_API_KEY to run the evals.");
const modelId = process.env.REVIEW_MODEL ?? REVIEW_MODEL;

const results = await runEvals(
  anthropicModel({ apiKey, workspaceId: process.env.ANTHROPIC_WORKSPACE_ID, model: modelId }),
  modelId,
  EVALS.filter((each) => each.card === card.id),
);
for (const r of results) {
  console.log(
    `${r.passed ? "pass" : "FAIL"} ${r.id}: ${r.title}${r.problems.length ? `\n     ${r.problems.join("\n     ")}` : ""}`,
  );
}

const file = new URL("./evals.json", import.meta.url);
const all = JSON.parse(readFileSync(file, "utf8")) as EvalFile;
const passed = results.filter((r) => r.passed).length;
all[`${card.id}@${card.version}`] = {
  fingerprint: fingerprint(cardContent(card)),
  model: modelId,
  ranAt: new Date().toISOString(),
  passed,
  total: results.length,
  cases: results,
};
writeFileSync(file, `${JSON.stringify(all, null, 2)}\n`);
console.log(
  `\n${card.id} ${card.version}: ${String(passed)} of ${String(results.length)} passed. Recorded in evals.json.`,
);
if (passed !== results.length) process.exitCode = 1;
