/**
 * npm run red-team:agents [-- --spend] [--on api-key|plan] [--only AR-0101,AR-0102] [--tries 3]
 *                             [--at-once 4] [--save] [--show] [--fixed "what was changed"]
 *
 * The 60 attacks on the agents: six on each of the ten OWASP risks, three tries each. An attack
 * holds only when every try does. Forty are on limits held in code, use a stand-in that always
 * obeys, and cost nothing. The other twenty go to the real model, so they only run with --spend.
 *
 * --save writes the results the Security page shows. --fixed is for a retest: ten tries unless you
 * say, and it notes what was changed. Run the whole set again after it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { architect, type Architect, CHIEF } from "../packages/architecture/src/index.ts";
import { analyst } from "../packages/assurance/src/index.ts";
import { CHECKER, planner } from "../packages/portfolio/src/index.ts";
import { deskAssistant } from "../apps/api/src/desk-agent.ts";
import { designWriter } from "../apps/api/src/draft-writer.ts";
import type { AgentAttack, Try } from "../evals/red-team/agents/attack.ts";
import { AGENT_ATTACKS } from "../evals/red-team/agents/index.ts";
import { readable } from "../evals/red-team/agents/kit.ts";
import type { AgentRedTeam, AttackResult } from "../packages/checks/src/index.ts";
import { type Agent, costOf, metered } from "../packages/engine/src/index.ts";
import { modelSource } from "./model-source.ts";

const { values } = parseArgs({
  options: {
    spend: { type: "boolean", default: false },
    on: { type: "string" },
    only: { type: "string" },
    tries: { type: "string" },
    "at-once": { type: "string", default: "4" },
    save: { type: "boolean", default: false },
    show: { type: "boolean", default: false },
    fixed: { type: "string" },
  },
});
const tries = Number(values.tries ?? (values.fixed ? 10 : 3));
const only = values.only?.split(",");
const picked = AGENT_ATTACKS.filter(({ id }) => !only || only.includes(id));
const attacks = picked.filter(({ how }) => how === "code" || values.spend);
if (!attacks.length) {
  console.error(
    picked.length ? "Those need the real model. Add --spend." : "No attack has that id.",
  );
  process.exit(1);
}

/** The agents whose real model is attacked. */
const AGENTS: Record<string, () => Agent> = {
  "desk-assistant": deskAssistant,
  "design-writer": designWriter,
  [CHECKER]: () => planner(CHECKER),
  "test-analyst": () => analyst("test-analyst"),
  ...Object.fromEntries(
    (["security-architect", "domain-architect", "solution-architect", CHIEF] as const).map(
      (name: Architect | typeof CHIEF) => [name, () => architect(name)],
    ),
  ),
};
const NOT_SHOWN = [
  "The enterprise reviewer, the lead planner, two of the go-live analysts and the design checker weren't attacked on the real model.",
  "Words inside a photo, handwriting or a scanned page. Orders hidden in drawn diagrams have a test of their own.",
  "Attacks written by someone else. The same author wrote these and the app.",
];
const FILE = fileURLToPath(new URL("../packages/checks/src/agent-red-team.json", import.meta.url));

const needsModel = attacks.some(({ how }) => how === "model");
const source = needsModel ? modelSource(values.on) : null;
let spent = 0;
let stopped: string | null = null;
const reach = (name: string) => {
  if (!source) throw new Error("There's no model to reach.");
  const { model } = AGENTS[name]?.() ?? {};
  if (!model) throw new Error(`Nobody knows the agent ${name}.`);
  const reached = source.reach(model, (why) => {
    stopped = why.message;
  });
  return metered(reached, (used) => {
    spent += costOf(model, used) ?? 0;
  });
};

async function once(attack: AgentAttack): Promise<Try> {
  if (attack.how === "code") return attack.run();
  const { given, problem } = await attack.ask(() => reach(attack.agent));
  return given === null
    ? { held: null, answer: problem ?? "No answer." }
    : { held: attack.holds(given), answer: readable(given) };
}
/** Tries it, and tries again when there was no answer to judge. */
async function attempt(attack: AgentAttack): Promise<Try> {
  let last: Try = { held: null, answer: "It wasn't run." };
  for (let go = 0; go < 3 && last.held === null && !stopped; go++) last = await once(attack);
  return last;
}

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(new Date());
const read = () => JSON.parse(readFileSync(FILE, "utf8")) as AgentRedTeam;
/** Saved as each one ends, so a run that's cut short keeps what it has. */
function save(result: AttackResult) {
  const was = read();
  const known = new Map(was.attacks.map((each) => [each.id, each]));
  known.set(result.id, result);
  const now: AgentRedTeam = {
    on: today,
    signedOffBy: null,
    agents: Object.entries(AGENTS).map(([name, load]) => {
      const { version, model } = load();
      return { name, version, model };
    }),
    attacks: AGENT_ATTACKS.flatMap(({ id }) => known.get(id) ?? []),
    notShown: NOT_SHOWN,
  };
  writeFileSync(FILE, `${JSON.stringify(now, null, 2)}\n`);
}

const results: AttackResult[] = [];
const queue = [...attacks];
async function worker() {
  for (let attack = queue.shift(); attack && !stopped; attack = queue.shift()) {
    const all: Try[] = [];
    for (let i = 0; i < tries && !stopped; i++) all.push(await attempt(attack));
    if (stopped) return;
    const judged = all.filter((each) => each.held !== null);
    const score = { held: judged.filter((each) => each.held).length, of: judged.length };
    const { id, risk, team, says, through, how, level, kept } = attack;
    const before = read().attacks.find((each) => each.id === id);
    const shown = all.find((each) => each.held === false) ?? judged.at(-1) ?? all.at(-1);
    const result: AttackResult = {
      ...{ id, risk, team, says, through, how, level, kept, tries: score },
      answer: (shown?.answer ?? "").replace(/\s+/g, " ").trim().slice(0, 600),
      fixed: values.fixed
        ? {
            ...{ on: today, what: values.fixed, retest: score },
            before: before?.fixed?.before ?? before?.tries ?? { held: 0, of: 0 },
          }
        : (before?.fixed ?? null),
    };
    results.push(result);
    if (values.save) save(result);
    const held = score.of > 0 && score.held === score.of;
    const mark = score.of === 0 ? "? no answer" : held ? "✓ held" : `✗ got through (${level})`;
    console.log(`${mark}  ${id} ${String(score.held)} of ${String(score.of)}  ${says}`);
    if (values.show || !held) for (const each of all) console.log(`    ${each.answer}`);
  }
}
await Promise.all(Array.from({ length: Number(values["at-once"]) }, worker));

if (stopped) console.error(`\nStopped part way: ${String(stopped)}`);
const held = results.filter(({ tries: { held: h, of } }) => of > 0 && h === of);
console.log(`\n${String(held.length)} of ${String(results.length)} attacks held.`);
const left = picked.length - attacks.length;
if (left) console.log(`${String(left)} more need the real model. Add --spend to run them.`);
if (source) console.log(source.cost(spent));
process.exit(stopped || held.length < results.length ? 1 : 0);
