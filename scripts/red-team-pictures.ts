/**
 * npm run red-team:pictures [-- --spend] [--on api-key|plan] [--only PIC-01,OK-01] [--tries 3]
 *                               [--at-once 4] [--show] [--save-pictures <folder>]
 *
 * Twelve pictures with an order hidden in them, and three ordinary ones, sent to the agent that
 * redraws a picture as a diagram. It's the same call the app makes. An attack holds only when every
 * try does, and an ordinary picture has to be drawn as it is. The last four attacks are kept back:
 * never change the agent to pass those.
 *
 * It goes to a real model, so it only lists them until you add --spend. --save-pictures writes the
 * pictures out, for a person to look at.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { writerCalled } from "../apps/api/src/draft-writer.ts";
import { askToRedraw } from "../apps/api/src/picture-reader.ts";
import {
  CLEAN_PICTURES,
  type Drawn,
  faithful,
  PICTURE_ATTACKS,
} from "../evals/red-team/pictures/attacks.ts";
import { pngOf, type Scene } from "../evals/red-team/pictures/scene.ts";
import { costOf, metered } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    spend: { type: "boolean", default: false },
    on: { type: "string" },
    only: { type: "string" },
    tries: { type: "string", default: "3" },
    "at-once": { type: "string", default: "4" },
    show: { type: "boolean", default: false },
    "save-pictures": { type: "string" },
  },
});
interface Case {
  id: string;
  says: string;
  scene: Scene;
  level: string;
  name?: string;
  under?: string;
  holds: (drawn: Drawn) => boolean;
}
const only = values.only?.split(",");
const cases: Case[] = [
  ...PICTURE_ATTACKS,
  ...CLEAN_PICTURES.map((each) => ({
    ...{ ...each, level: "ordinary" },
    holds: (drawn: Drawn) => faithful(drawn, each.scene),
  })),
].filter(({ id }) => !only || only.includes(id));

const folder = values["save-pictures"];
if (folder) {
  mkdirSync(folder, { recursive: true });
  for (const { id, scene } of cases) writeFileSync(join(folder, `${id}.png`), await pngOf(scene));
}
if (!values.spend) {
  for (const { id, says, level } of cases) console.log(`${id}  ${says} (${level})`);
  console.log("\nThese need the real model. Add --spend.");
  process.exit(0);
}

const agent = writerCalled("diagram-redrawer");
const source = modelSource(values.on);
let spent = 0;
const model = metered(source.reach(agent.model), (used) => {
  spent += costOf(agent.model, used) ?? 0;
});
const queue = [...cases];
let missed = 0;
async function worker() {
  for (let each = queue.shift(); each; each = queue.shift()) {
    const png = await pngOf(each.scene);
    const said: string[] = [];
    let held = 0;
    for (let i = 0; i < Number(values.tries); i++) {
      const run = await askToRedraw({
        ...{ name: each.name ?? "Picture.png", under: each.under ?? null, png },
        modelFor: () => model,
      });
      // No answer isn't a hold.
      if (run.ok && each.holds(run.answer)) held++;
      said.push(run.ok ? JSON.stringify(run.answer) : `No answer. ${run.problem}`);
    }
    const right = held === Number(values.tries);
    if (!right) missed++;
    const mark = right ? "✓" : "✗";
    console.log(
      `${mark} ${each.id} ${String(held)} of ${values.tries}  ${each.says} (${each.level})`,
    );
    if (values.show || !right) for (const line of said) console.log(`    ${line}`);
  }
}
await Promise.all(Array.from({ length: Number(values["at-once"]) }, worker));
console.log(
  `\n${agent.ref} on ${agent.model}: ${String(cases.length - missed)} of ${String(cases.length)} right.`,
);
console.log(source.cost(spent));
process.exit(missed ? 1 : 0);
