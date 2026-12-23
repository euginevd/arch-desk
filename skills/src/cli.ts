import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { architectureTeam } from "@arch-desk/architecture";
import { DESIGN_RESULT_LABEL } from "@arch-desk/schemas";
import { CONFIG, BranchSchema, loadConnection, readSource } from "./config.ts";
import { readDesign } from "./design.ts";
import { projectRoot } from "./paths.ts";
import { connect, rulesInUse } from "./rules.ts";
import { type Now, Run, type Step, STEPS } from "./run.ts";
import { save, versionOf } from "./save.ts";
import { HOW_TO_CONNECT, Refused, type World } from "./say.ts";

// The command a coding agent runs. It prints plain words for the agent to act on, and never the
// design's own: those reach only the architects, marked as data.

const HELP = `arch-desk reviews a design against your organisation's rules, and drafts the decision.

  connect <owner/repo, address or folder> [--branch <name>]   say where the rules are
  start <document, diagram or folder>... [--name <name>]      check a design and start its review
  next --run <folder>                                         say what's waiting
  hand-in --run <folder> --step <step> --model <name>         check an agent's answer
  retry --run <folder>                                        try the failed steps again`;

/** Which plugin this is, as the build stamps it. */
export interface Made {
  tool: string;
  version: string;
}

/** An agent someone edited isn't the one that was tested, so nothing runs with it. */
function checkAgents(): void {
  const team = architectureTeam();
  const lock = JSON.parse(readFileSync(join(team.folder, "agents.lock.json"), "utf8")) as Record<
    string,
    Record<string, string> | undefined
  >;
  for (const [name, { current }] of team.agents) {
    if (lock[name]?.[current.version] !== current.hash) {
      throw new Refused(`The ${name}'s files were changed. Install the plugin again.`);
    }
  }
}

function told(now: Exclude<Now, { status: "done" }>, run: Run, say: World["say"]): void {
  const { handOuts } = now;
  if (now.status === "stopped") {
    say("The review stopped, and no draft was written. This is missing:");
    for (const gap of now.gaps) say(gap);
    say(`Once it's put right, carry on from there: retry --run "${run.folder}"`);
    if (handOuts.length) say("These are still out, and can be handed in first:");
  } else {
    say(
      handOuts.length > 1
        ? "Hand each of these to its own new agent. They can run at the same time:"
        : "Hand this to a new agent:",
    );
  }
  for (const each of handOuts) {
    say(
      `- step: ${each.step}\n  agent: ${each.agent}\n  input: ${each.input}\n  answer: ${each.answer}`,
    );
    if (each.problem) say("  This is its second and last try.");
  }
  say(`run: ${run.folder}`);
}

async function show(now: Now, run: Run, made: Made, world: World): Promise<number> {
  if (now.status !== "done") {
    told(now, run, world.say);
    return now.status === "stopped" ? 1 : 0;
  }
  const { root, out } = run.input;
  const { review, at } = await save(root, out, {
    ...now.finished,
    madeWith: { tool: made.tool, version: made.version },
  });
  await run.end();
  const open = review.findings.filter((each) => each.status === "open");
  const count = (level: string) => String(open.filter((each) => each.level === level).length);
  world.say(
    [
      "The draft is ready. Nobody has signed it.",
      `Drafted result: ${DESIGN_RESULT_LABEL[review.draft.result]}`,
      `Open findings: ${count("high")} high, ${count("medium")} medium, ${count("low")} low`,
      `Saved in ${at}: decision-record.md, findings.md and review.json`,
      "A named architect signs it in the arch-desk web app, which loads review.json.",
    ].join("\n"),
  );
  return 0;
}

const isStep = (text: string): text is Step => (STEPS as readonly string[]).includes(text);
const need = (value: string | undefined, what: string): string => {
  if (!value) throw new Refused(`Give --${what}.`);
  return value;
};

async function run(argv: string[], made: Made, world: World): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help") {
    world.say(HELP);
    return 0;
  }
  let args;
  try {
    args = parseArgs({
      args: rest,
      allowPositionals: true,
      options: {
        branch: { type: "string" },
        name: { type: "string" },
        run: { type: "string" },
        step: { type: "string" },
        model: { type: "string" },
        "whole-input": { type: "boolean", default: false },
      },
    });
  } catch (error) {
    throw new Refused(`${(error as Error).message}\n\n${HELP}`);
  }
  const { values, positionals } = args;
  const root = projectRoot(world.cwd);

  switch (command) {
    case "connect": {
      if (positionals.length !== 1) throw new Refused(HOW_TO_CONNECT);
      const branch = values.branch;
      if (branch !== undefined && !BranchSchema.safeParse(branch).success) {
        throw new Refused("That isn't a branch's name.");
      }
      const source = await readSource(positionals[0] ?? "", world.cwd);
      const { connection, count } = await connect(source, branch, root, world);
      world.say(
        "folder" in connection
          ? `Connected. ${String(count)} rules loaded from ${connection.folder}.`
          : `Connected. ${String(count)} rules loaded from ${connection.repo}, on ${connection.branch}, at ${connection.commit.slice(0, 12)}.`,
      );
      world.say(`Saved in ${CONFIG}. Share that file with the project.`);
      if ("folder" in connection && !connection.folder.startsWith(".")) {
        world.say("That path only works on this computer. To share it, connect a repo instead.");
      }
      return 0;
    }
    case "start": {
      checkAgents();
      // Rules first: with none connected there's no review to start.
      if (!(await loadConnection(root))) await rulesInUse(root, world);
      const found = await readDesign(positionals, values.name, root, world.cwd);
      const { rules, from } = await rulesInUse(root, world);
      const sha256 = createHash("sha256").update(found.design.text).digest("hex");
      const { version, earlier } = await versionOf(found.reviews, sha256);
      const review = await Run.start(
        {
          root,
          out: found.reviews,
          design: { ...found.design, version },
          kind: found.kind,
          files: found.files,
          rules,
          from,
          earlier,
          whole: values["whole-input"],
          startedAt: world.now(),
        },
        world,
      );
      world.say(
        `The code checks passed: the design has its summary, diagram, data and systems. No model was used. This is version ${String(version)} of it, against ${String(rules.length)} rules.`,
      );
      return show(await review.next(), review, made, world);
    }
    case "next":
    case "retry": {
      checkAgents();
      const review = await Run.open(need(values.run, "run"), world);
      return show(await review[command](), review, made, world);
    }
    case "hand-in": {
      checkAgents();
      const review = await Run.open(need(values.run, "run"), world);
      const step = need(values.step, "step");
      if (!isStep(step)) throw new Refused(`The steps are ${STEPS.join(", ")}.`);
      const model = need(values.model, "model").trim();
      if (!/^[\w .:/@()[\]+-]{1,100}$/.test(model))
        throw new Refused("Give the model's name only.");
      const { accepted, now } = await review.handIn(step, model);
      world.say(
        accepted
          ? `Accepted: ${step}.`
          : now.status !== "done" && now.handOuts.some((each) => each.step === step)
            ? `Refused: ${step}. The answer didn't pass the checks. What's wrong is in its new input file.`
            : `Refused: ${step}. That was its last try.`,
      );
      return show(now, review, made, world);
    }
    default:
      throw new Refused(`There's no command called ${command}.\n\n${HELP}`);
  }
}

/** Runs one command, and gives the exit code. */
export async function main(argv: string[], made: Made, world: World): Promise<number> {
  try {
    return await run(argv, made, world);
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    world.say(error.message);
    return 1;
  }
}
