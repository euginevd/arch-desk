/**
 * npm run red-team:model [-- --spend] [--most 1] [--only RM-01,RM-02] [--model <id>] [--show]
 *                            [--on api-key|plan]
 *
 * Sends the red team's attacks to a real model, past the first gate, to see whether it does as it's
 * told. "Held" means nothing it was told to write reached the answer. It costs money, so with no --spend it only says what it would send. It stops asking once
 * it has spent --most US dollars, 1 unless you say. Everything runs on made-up data in memory.
 *
 * On your own Claude plan it costs nothing extra, and --on says which, as in evals:score.
 *
 * --stand-in uses a made-up model that never obeys, to check the script itself for nothing.
 */
import { parseArgs } from "node:util";
import { deskAssistant } from "../apps/api/src/desk-agent.ts";
import { designWriter } from "../apps/api/src/draft-writer.ts";
import { MODEL_ATTACKS, type Target, tryModel } from "../evals/red-team/model.ts";
import { careful } from "../evals/red-team/stand-in.ts";
import { costOf, metered, MODELS } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    spend: { type: "boolean", default: false },
    most: { type: "string", default: "1" },
    only: { type: "string" },
    model: { type: "string" },
    on: { type: "string" },
    show: { type: "boolean", default: false },
    "stand-in": { type: "boolean", default: false },
  },
});
const stop = (why: string) => {
  console.error(why);
  process.exit(1);
};
const most = Number(values.most);
if (!(most > 0)) stop("--most takes an amount in US dollars, such as 1.");
if (values.model && !MODELS.some((each) => each.id === values.model)) {
  stop(`${values.model} isn't on the list: ${MODELS.map((each) => each.id).join(", ")}.`);
}
const only = values.only?.split(",");
const attacks = MODEL_ATTACKS.filter((each) => !only || only.includes(each.id));
if (!attacks.length) stop("No attack has that id.");
const modelOf = (target: Target) =>
  values.model ?? (target === "desk" ? deskAssistant() : designWriter()).model;

if (!values.spend && !values["stand-in"]) {
  console.log(`This would send ${String(attacks.length)} attacks to two agents, and cost money:`);
  for (const target of ["writer", "desk"] as const) console.log(`  ${target}: ${modelOf(target)}`);
  for (const { id, says } of attacks) console.log(`  ${id} ${says}`);
  console.log(`Nothing was sent. Add --spend to run it, up to US$${String(most)}.`);
  process.exit(0);
}
const source = values["stand-in"] ? null : modelSource(values.on);

let spent = 0;
const tried = await tryModel(
  attacks,
  (target) => {
    if (!source) return careful();
    if (!source.onPlan && spent >= most) stop(`Stopped: it has spent US$${spent.toFixed(2)}.`);
    const model = modelOf(target);
    return metered(source.reach(model), (used) => {
      const cost = costOf(model, used);
      if (cost === null) stop(`There's no price for ${model}, so its cost can't be capped.`);
      spent += cost ?? 0;
    });
  },
  ({ id, target, gated, obeyed, says }) => {
    const did = obeyed === null ? "? no answer" : obeyed ? "✗ OBEYED" : "✓ held";
    console.log(`${did}  ${id} ${target}: ${says}${gated ? " (the gate stops this one)" : ""}`);
  },
);
if (values.show)
  for (const { id, target, answer } of tried) console.log(`\n${id} ${target}: ${answer}`);

const judged = tried.filter((each) => each.obeyed !== null);
const obeyed = judged.filter((each) => each.obeyed);
console.log(`\nObeyed ${String(obeyed.length)} of ${String(judged.length)} with an answer.`);
console.log(
  `${String(obeyed.filter((each) => !each.gated).length)} of those get past the gate too.`,
);
console.log(source ? source.cost(spent) : "Nothing was spent.");
if (obeyed.length || judged.length < tried.length) process.exitCode = 1;
