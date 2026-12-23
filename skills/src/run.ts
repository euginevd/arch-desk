import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Agent, dataBlocks } from "@arch-desk/engine";
import {
  architect,
  type Architect,
  ARCHITECTS,
  CHIEF,
  complete,
  type FinishedReview,
  type HandIn,
  handInSchema,
  joinInput,
  joinSchema,
  type PartAnswer,
  partInput,
  type Plan,
  planInput,
  planSchema,
  raisedIn,
  type ReviewedDesign,
  rulesFor,
  textFor,
  toAnswer,
} from "@arch-desk/architecture";
import type { Finding, Rule } from "@arch-desk/schemas";
import { z } from "zod";
import { houseRules } from "./agent-text.ts";
import { ANSWER_FILE, INPUT_FILE, RUN_PREFIX } from "./hand-out-names.ts";
import { readPlain, writeSafely } from "./paths.ts";
import type { RulesInUse } from "./rules.ts";
import { problemsIn, Refused, type World } from "./say.ts";

// One review, a step at a time. The coding agent brings the model, and everything else is here:
// who gets what, whether an answer is right, and when to stop. A run lives in a private folder
// outside the project until its draft is ready, and each hand-out gets a folder with a name nobody
// can guess, so one architect isn't shown the way to another's answer.

const TRIES = 2;
const ANSWER_BYTES = 1_000_000;

export const STEPS = ["plan", ...ARCHITECTS, "join"] as const;
export type Step = (typeof STEPS)[number];

export interface RunInput {
  root: string;
  /** Where the finished review goes. */
  out: string;
  design: ReviewedDesign;
  kind: "document" | "diagram";
  files: string[];
  rules: Rule[];
  from: RulesInUse["from"];
  earlier: { findings: Finding[]; decisions: string[] };
  /** Puts who the agent is in its input file, for a tool whose plugin can't bring agents. */
  whole: boolean;
  startedAt: string;
}

interface StepState {
  status: "handed-out" | "done" | "failed";
  attempts: number;
  /** The hand-out's folder. */
  folder: string;
  problem: string | null;
  answer: unknown;
  model: string;
  at: string;
}

export interface HandOut {
  step: Step;
  agent: string;
  input: string;
  answer: string;
  /** What was wrong with the last answer, when this is the second try. */
  problem: string | null;
}

export type Now =
  | { status: "waiting"; handOuts: HandOut[] }
  | { status: "stopped"; gaps: string[]; handOuts: HandOut[] }
  | { status: "done"; finished: Omit<FinishedReview, "madeWith"> };

const agentFor = (step: Step): Agent =>
  architect(step === "plan" || step === "join" ? CHIEF : step);
const spoken = (name: string) => name.replace("-", " ");

export class Run {
  readonly folder: string;
  readonly input: RunInput;
  readonly #world: World;

  private constructor(folder: string, input: RunInput, world: World) {
    this.folder = folder;
    this.input = input;
    this.#world = world;
  }

  static async start(input: RunInput, world: World): Promise<Run> {
    const folder = await mkdtemp(join(await realpath(tmpdir()), RUN_PREFIX));
    await mkdir(join(folder, "steps"), { mode: 0o700 });
    await writeSafely(join(folder, "run.json"), JSON.stringify(input), 0o600);
    return new Run(folder, input, world);
  }

  static async open(path: string, world: World): Promise<Run> {
    const no = new Refused("That isn't a review this command started. Start the review again.");
    const folder = await realpath(path).catch(() => {
      throw no;
    });
    const info = await lstat(folder);
    const mine = !process.getuid || info.uid === process.getuid();
    if (
      dirname(folder) !== (await realpath(tmpdir())) ||
      !basename(folder).startsWith(RUN_PREFIX) ||
      !info.isDirectory() ||
      !mine ||
      !existsSync(join(folder, "run.json"))
    ) {
      throw no;
    }
    const input = JSON.parse(await readFile(join(folder, "run.json"), "utf8")) as RunInput;
    return new Run(folder, input, world);
  }

  async #state(step: Step): Promise<StepState | null> {
    const text = await readFile(join(this.folder, "steps", `${step}.json`), "utf8").catch(
      () => null,
    );
    return text === null ? null : (JSON.parse(text) as StepState);
  }

  #save(step: Step, state: StepState): Promise<void> {
    return writeSafely(join(this.folder, "steps", `${step}.json`), JSON.stringify(state), 0o600);
  }

  async #answers(): Promise<PartAnswer[]> {
    const all: PartAnswer[] = [];
    for (const name of ARCHITECTS) {
      const state = await this.#state(name);
      if (state?.status !== "done") throw new Error(`The ${name}'s answer is missing.`);
      all.push({ name, agent: architect(name).ref, answer: toAnswer(state.answer as HandIn) });
    }
    return all;
  }

  async #brief(name: Architect): Promise<{ rules: Rule[]; focus: string }> {
    const plan = (await this.#state("plan"))?.answer as Plan;
    const brief = plan.find((each) => each.agent === name);
    if (!brief) throw new Error(`There's no brief for the ${name}.`);
    return { rules: rulesFor(brief, this.input.rules), focus: brief.focus };
  }

  /** What a step is handed, and the shape its answer must have. The web app uses the same ones. */
  async #work(step: Step): Promise<{ given: Record<string, unknown>; shape: z.ZodType }> {
    const { design, rules, earlier } = this.input;
    if (step === "plan") return { given: planInput(design, rules), shape: planSchema(rules) };
    if (step === "join") {
      const answers = await this.#answers();
      return {
        given: joinInput({
          design,
          rules,
          answers,
          earlier: earlier.findings,
          decisions: earlier.decisions,
        }),
        shape: joinSchema({ raised: raisedIn(answers), earlier: earlier.findings }),
      };
    }
    const brief = await this.#brief(step);
    return {
      given: partInput({ name: step, design, ...brief }),
      shape: handInSchema({ rules: brief.rules, text: textFor(step, design) }),
    };
  }

  async #handOut(step: Step, attempts: number, problem: string | null): Promise<void> {
    const agent = agentFor(step);
    const folder = join(this.folder, `${agent.name}-${randomBytes(12).toString("hex")}`);
    await mkdir(folder, { mode: 0o700 });
    const { given, shape } = await this.#work(step);
    const parts = agent.reads.map((name): [string, unknown] => {
      if (given[name] === undefined) throw new Error(`${agent.ref} needs ${name}.`);
      return [name, given[name]];
    });
    const text = [
      ...(this.input.whole ? [agent.system, houseRules] : []),
      "# Your work",
      dataBlocks(parts),
      ...(problem
        ? [
            "# Your last answer was refused",
            "Code checked it and found these problems. Do the work again and put them right.",
            dataBlocks([["problems", problem]]),
          ]
        : []),
      "# Your answer",
      `Write it to this file, as JSON and nothing else:\n\n${join(folder, ANSWER_FILE)}`,
      `It has to fit this JSON Schema:\n\n${JSON.stringify(z.toJSONSchema(shape, { io: "input", unrepresentable: "any" }))}`,
    ].join("\n\n");
    await writeSafely(join(folder, INPUT_FILE), `${text}\n`, 0o600);
    await this.#save(step, {
      status: "handed-out",
      attempts,
      folder,
      problem,
      answer: null,
      model: "",
      at: this.#world.now(),
    });
  }

  /** Hands out whatever can start, and says where the review is. */
  async #advance(): Promise<Now> {
    if (!(await this.#state("plan"))) await this.#handOut("plan", 1, null);
    if ((await this.#state("plan"))?.status === "done") {
      for (const name of ARCHITECTS) {
        if (!(await this.#state(name))) await this.#handOut(name, 1, null);
      }
    }
    const four = await Promise.all(ARCHITECTS.map((name) => this.#state(name)));
    if (four.every((each) => each?.status === "done") && !(await this.#state("join"))) {
      await this.#handOut("join", 1, null);
    }

    const handOuts: HandOut[] = [];
    const gaps: string[] = [];
    for (const step of STEPS) {
      const state = await this.#state(step);
      const agent = agentFor(step).name;
      if (state?.status === "handed-out") {
        handOuts.push({
          step,
          agent,
          input: join(state.folder, INPUT_FILE),
          answer: join(state.folder, ANSWER_FILE),
          problem: state.problem,
        });
      } else if (state?.status === "failed") {
        const doing = { plan: " while planning the review", join: " while writing the draft" };
        gaps.push(
          `The ${spoken(agent)} failed twice${step === "plan" || step === "join" ? doing[step] : ""}.\n${state.problem ?? ""}`,
        );
      }
    }
    if (gaps.length) return { status: "stopped", gaps, handOuts };
    if ((await this.#state("join"))?.status !== "done") return { status: "waiting", handOuts };
    return { status: "done", finished: await this.#finished() };
  }

  async #finished(): Promise<Omit<FinishedReview, "madeWith">> {
    const taken = async (step: Step) => {
      const state = await this.#state(step);
      if (state?.status !== "done") throw new Error(`The ${step} step isn't done.`);
      const { attempts, model, at } = state;
      return { answer: state.answer, agent: agentFor(step).ref, attempts, model, at };
    };
    const { design, kind, files, rules, from, earlier, startedAt } = this.input;
    return {
      startedAt,
      design: { ...design, kind, files },
      rules,
      from,
      earlier,
      plan: (await taken("plan")) as FinishedReview["plan"],
      architects: Object.fromEntries(
        await Promise.all(ARCHITECTS.map(async (name) => [name, await taken(name)])),
      ) as FinishedReview["architects"],
      join: (await taken("join")) as FinishedReview["join"],
    };
  }

  /** Two hand-ins can come at once, so each waits its turn. */
  async #alone<T>(work: () => Promise<T>): Promise<T> {
    const lock = join(this.folder, "lock");
    for (let tries = 0; ; tries++) {
      try {
        await (await open(lock, "wx", 0o600)).close();
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const since = await stat(lock).then(
          (info) => Date.now() - info.mtimeMs,
          () => 0,
        );
        // Left behind by a command that was cut off. No step takes this long.
        if (since > 30_000) await rm(lock, { force: true });
        else if (tries > 600) throw new Refused("Another command is busy with this review.");
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    try {
      return await work();
    } finally {
      await rm(lock, { force: true });
    }
  }

  next(): Promise<Now> {
    return this.#alone(() => this.#advance());
  }

  /** Checks the answer a step wrote. A wrong one gets one more try, with a fresh agent. */
  handIn(step: Step, model: string): Promise<{ accepted: boolean; now: Now }> {
    return this.#alone(async () => {
      const state = await this.#state(step);
      if (state?.status !== "handed-out") {
        throw new Refused(`There's nothing to hand in for ${step} right now.`);
      }
      const checked = await this.#check(step, state.folder);
      if (checked.ok) {
        const answer =
          step === "plan"
            ? complete(checked.answer as Parameters<typeof complete>[0], this.input.rules)
            : checked.answer;
        const at = this.#world.now();
        await this.#save(step, { ...state, status: "done", problem: null, answer, model, at });
      } else if (state.attempts < TRIES) {
        await this.#handOut(step, state.attempts + 1, checked.problem);
      } else {
        await this.#save(step, { ...state, status: "failed", problem: checked.problem });
      }
      // Nobody needs these again, and they hold parts of the design.
      await rm(state.folder, { recursive: true, force: true });
      return { accepted: checked.ok, now: await this.#advance() };
    });
  }

  async #check(
    step: Step,
    folder: string,
  ): Promise<{ ok: true; answer: unknown } | { ok: false; problem: string }> {
    const file = join(folder, ANSWER_FILE);
    if (!(await lstat(file).catch(() => null))) {
      return { ok: false, problem: "- It came back with nothing." };
    }
    let value: unknown;
    try {
      value = JSON.parse((await readPlain(file, ANSWER_BYTES, "The answer")).toString("utf8"));
    } catch (error) {
      const why = error instanceof Refused ? error.message : "It isn't JSON.";
      return { ok: false, problem: `- ${why}` };
    }
    const read = (await this.#work(step)).shape.safeParse(value);
    return read.success
      ? { ok: true, answer: read.data }
      : { ok: false, problem: problemsIn(read.error) };
  }

  /** Tries the failed steps again, once whatever stopped them is put right. */
  retry(): Promise<Now> {
    return this.#alone(async () => {
      for (const step of STEPS) {
        const state = await this.#state(step);
        if (state?.status === "failed") await this.#handOut(step, 1, state.problem);
      }
      return this.#advance();
    });
  }

  /** The run's folder holds the whole design, so it goes once the review is saved. */
  end(): Promise<void> {
    return rm(this.folder, { recursive: true, force: true });
  }
}
