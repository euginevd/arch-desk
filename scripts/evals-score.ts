/**
 * npm run evals:score [-- --final] [--runs 2] [--only case-summary,outage-map] [--model <id>]
 *                            [--most 5] [--set reef --rules <folder> [--save]] [--on api-key|plan]
 *
 * Scores the five AI reviewers on the test designs with a real model. It costs money: the end of the
 * run says how much. The key comes from .env or the environment.
 *
 * It stops once it has spent --most US dollars, 5 unless you say. Calls already under way then are
 * still charged, so it can go a little over. A run that stops this way records no score.
 *
 * --on plan runs it on your own Claude plan, through Claude Code, and uses no API credit. It counts
 * towards the plan's limits, and stops at them. EVALS_ON in .env sets it for every run, and --on
 * wins. The scores say which way they ran.
 *
 * Without --final it leaves out the held-back designs and records nothing, for working on an agent.
 * With --final it runs every design and writes each agent's score to teams/architecture/scores.json.
 *
 * --set scores the designs in evals/<set> against an organisation's own rules. They aren't in this
 * repo, so --rules is a copy of theirs, at the commit in evals/<set>/source.json. --save records the
 * scores in evals/<set>/scores.json, with how many designs they cover. They say how the models
 * compare, and never let the app use one: only --final does that.
 *
 * Every answer is kept in evals/results, so a run that's cut off carries on where it stopped. It
 * starts again from nothing once an agent, a rule or a design changes.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  checkDesigns,
  FINAL_RUNS,
  loadDesigns,
  loadEvalRules,
  loadSet,
  loadSetRules,
  PLAN_TOKEN,
  planModel,
  PlanStopped,
  setFolder,
  SETS,
  testTeam,
} from "../evals/src/index.ts";
import {
  anthropicModel,
  costOf,
  type Json,
  metered,
  MODELS,
} from "../packages/engine/src/index.ts";
import {
  missed,
  PASS_MARKS,
  type Score,
  SCORES,
  theFive,
} from "../teams/architecture/src/index.ts";

const { values } = parseArgs({
  options: {
    final: { type: "boolean", default: false },
    runs: { type: "string", default: String(FINAL_RUNS) },
    only: { type: "string" },
    model: { type: "string" },
    "at-once": { type: "string", default: "4" },
    most: { type: "string", default: "5" },
    set: { type: "string" },
    rules: { type: "string" },
    save: { type: "boolean", default: false },
    on: { type: "string", default: process.env.EVALS_ON || "api-key" },
  },
});
const runs = Number(values.runs);
const only = values.only?.split(",");
if (values.final && (only || runs < FINAL_RUNS)) {
  console.error("A final score needs every design, at least twice.");
  process.exit(1);
}
if (values.model && !MODELS.some((each) => each.id === values.model)) {
  console.error(`${values.model} isn't on the list: ${MODELS.map((each) => each.id).join(", ")}.`);
  process.exit(1);
}
const most = Number(values.most);
if (!(most > 0)) {
  console.error("--most takes an amount in US dollars, such as 5.");
  process.exit(1);
}
if (values.on !== "api-key" && values.on !== "plan") {
  console.error("--on and EVALS_ON take api-key or plan.");
  process.exit(1);
}
const onPlan = values.on === "plan";
const secret = onPlan ? PLAN_TOKEN : "ANTHROPIC_API_KEY";
const key = process.env[secret] ?? "";
if (!key) {
  console.error(
    `Set ${secret} in .env first.${onPlan ? " Run claude setup-token to make one." : ""}`,
  );
  process.exit(1);
}
console.log(onPlan ? "On your Claude plan. No API credit is used.\n" : "On the API key.\n");

const setName = SETS.find((each) => each === values.set);
if (values.set && (!setName || !values.rules || values.final)) {
  console.error(`--set takes ${SETS.join(" or ")}, needs --rules, and doesn't go with --final.`);
  process.exit(1);
}

/** The designs and rules of a set, once the copy of the rules is the one the set was written for. */
async function fromSet(name: (typeof SETS)[number], folder: string) {
  const { source, designs } = loadSet(name);
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", folder, ...args], { encoding: "utf8" }).trim();
  if (git("rev-parse", "HEAD") !== source.commit || git("status", "--porcelain")) {
    throw new Error(`${folder} has to be a clean copy of ${source.repo} at ${source.commit}.`);
  }
  const { rules, problems } = await loadSetRules(source, folder);
  return { designs, rules, problems: [...problems, ...checkDesigns(designs, rules)] };
}
const chosen =
  setName && values.rules
    ? await fromSet(setName, values.rules)
    : {
        ...(await loadEvalRules()),
        designs: loadDesigns({ heldBack: values.final ? "include" : "leave-out" }),
      };
const { rules } = chosen;
if (chosen.problems.length) throw new Error(chosen.problems.join("\n"));
const designs = chosen.designs.filter((each) => !only || only.includes(each.slug));
const agents = theFive();
const modelOf = (agent: { model: string }) => values.model ?? agent.model;

const folder = fileURLToPath(new URL("../evals/results/", import.meta.url));

const spent = new Map<string, { input: number; output: number; dollars: number | null }>();
const started = Date.now();
const limit = new AbortController();
/** What it has cost so far. Null when a model has no price. */
const dollarsSpent = () =>
  [...spent.values()].reduce<number | null>(
    (sum, { dollars }) => (sum === null || dollars === null ? null : sum + dollars),
    0,
  );
/** What was used, by model, and what it came to. */
function sayCost() {
  for (const [model, { input, output }] of spent) {
    console.log(`\n${model}: ${String(input)} tokens in, ${String(output)} out.`);
  }
  const total = dollarsSpent();
  const minutes = String(Math.round((Date.now() - started) / 60_000));
  console.log(
    total === null
      ? `There's no price for one of the models. It took ${minutes} minutes.`
      : onPlan
        ? `On your Claude plan, in ${minutes} minutes. On an API key it would be about US$${total.toFixed(2)}.`
        : `About US$${total.toFixed(2)}, in ${minutes} minutes.`,
  );
}

const { all, scores } = await testTeam({
  signal: limit.signal,
  designs,
  rules,
  runs,
  model: values.model,
  ...(onPlan && { via: "plan" as const }),
  atOnce: Number(values["at-once"]),
  modelFor: (agent) =>
    metered(
      onPlan
        ? planModel({
            token: key,
            model: modelOf(agent),
            onStopped: (why) => {
              limit.abort(why);
            },
          })
        : anthropicModel({
            apiKey: key,
            workspaceId: process.env.ANTHROPIC_WORKSPACE_ID || undefined,
            model: modelOf(agent),
          }),
      ({ model, input, output }) => {
        const was = spent.get(model) ?? { input: 0, output: 0, dollars: 0 };
        const cost = costOf(model, { input, output });
        spent.set(model, {
          input: was.input + input,
          output: was.output + output,
          dollars: was.dollars === null || cost === null ? null : was.dollars + cost,
        });
        // With no price there's nothing to count, so it stops rather than spend blind.
        if (!onPlan && (dollarsSpent() ?? Infinity) >= most) limit.abort();
      },
    ),
  answers(name) {
    const file = `${folder}${name}.json`;
    mkdirSync(dirname(file), { recursive: true });
    const steps = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as Record<
      string,
      Json
    >;
    return {
      load: () => Promise.resolve(steps),
      save: (step, result) => {
        steps[step] = result;
        writeFileSync(file, JSON.stringify(steps, null, 2));
        return Promise.resolve();
      },
    };
  },
  onDone: (name, problem) => {
    console.log(problem ? `✗ ${name}: ${problem}` : `✓ ${name}`);
  },
}).catch((error: unknown) => {
  const { reason } = limit.signal as { reason: unknown };
  if (reason instanceof PlanStopped) {
    console.error(`\n${reason.message} What finished is kept, so run it again to carry on.`);
  } else if (limit.signal.aborted) {
    console.error(`\nStopped at the limit of US$${String(most)}. What finished is kept.`);
  } else {
    console.error(error);
  }
  sayCost();
  process.exit(1);
});

for (const agent of agents) {
  const { measures, notes } = all[agent.name] ?? { measures: null, notes: [] };
  if (!measures) continue;
  console.log(`\n${agent.ref} on ${modelOf(agent)}`);
  for (const mark of PASS_MARKS) {
    // One run can't show whether the next would agree.
    const value = mark.name.startsWith("Same") && runs < 2 ? null : mark.value(measures);
    console.log(
      `  ${mark.name}: ${value === null ? "not measured" : `${String(Math.round(value * 100))}%`}`,
    );
  }
  for (const text of missed(measures)) console.log(`  MISSED ${text}`);
  // What a held-back design tripped on stays out of sight, so nobody tunes an agent to it.
  const own = notes.filter((note) => !designs.some((d) => d.heldBack && note.startsWith(d.slug)));
  for (const note of own) console.log(`  - ${note}`);
  if (own.length < notes.length) {
    console.log(`  - and ${String(notes.length - own.length)} on held-back designs`);
  }
}

if (setName && values.save) {
  const file = `${setFolder(setName)}scores.json`;
  const was = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : []) as Score[];
  const kept = was.filter(
    (old) =>
      !scores.some(
        (now) => now.model === old.model && now.designs === old.designs && now.via === old.via,
      ),
  );
  writeFileSync(file, `${JSON.stringify([...kept, ...scores], null, 2)}\n`);
  console.log(`\nSaved to evals/${setName}/scores.json.`);
}

if (values.final) {
  const kept = SCORES.filter(
    (was) =>
      !scores.some(
        (now) => now.agent === was.agent && now.version === was.version && now.model === was.model,
      ),
  );
  const file = fileURLToPath(new URL("../teams/architecture/scores.json", import.meta.url));
  writeFileSync(file, `${JSON.stringify([...kept, ...scores], null, 2)}\n`);
  console.log("\nSaved to teams/architecture/scores.json.");
}

sayCost();
