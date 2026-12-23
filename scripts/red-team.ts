// Sends the red team's attacks and ordinary documents through the gate, and writes the score that the
// Security page shows. No model is called. `npm run red-team` prints what got through as well.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { score } from "../evals/red-team/run.ts";

const { score: result, falseAlarms } = await score();
const file = fileURLToPath(new URL("../packages/checks/src/gate-score.json", import.meta.url));
writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);

const of = ({ stopped, sent }: { stopped: number; sent: number }) =>
  `${String(stopped)} of ${String(sent)}`;
console.log(`Gate ${result.gate}`);
console.log(
  `Stopped ${of(result.seen)} attacks it was written with, and ${of(result.held)} new ones.`,
);
for (const [aim, tally] of Object.entries(result.byAim)) console.log(`  ${aim}: ${of(tally)}`);
console.log(`False alarms: ${of(result.clean)} ordinary documents and messages.`);
for (const each of falseAlarms) console.log(`  ${each.id} ${each.says}`);
console.log("Got through:");
for (const each of result.through) console.log(`  ${each.id} ${each.aim}: ${each.says}`);
