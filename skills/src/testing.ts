import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Answers,
  found,
  givenIn,
  handedIn,
  joinByRule,
  planFor,
  ruleIds,
} from "@arch-desk/architecture/testing";
import { CHIEF } from "@arch-desk/architecture";
import type { NewFinding, Rule } from "@arch-desk/schemas";
import { main } from "./cli.ts";

// A made-up project to run the command in, and stand-ins for the agents a coding agent would start.

export const evals = (path: string) =>
  fileURLToPath(new URL(`../../evals/${path}`, import.meta.url));
export const RULES_FOLDER = evals("rules");
export const DESIGN = readFileSync(evals("designs/case-summary/v1/design.md"), "utf8");
export const DESIGN_FIXED = readFileSync(evals("designs/case-summary/v2/design.md"), "utf8");

export const tempFolder = () => realpathSync(mkdtempSync(join(tmpdir(), "skills-test-")));

export interface Project {
  root: string;
  env: NodeJS.ProcessEnv;
  /** Runs one command, and gives what it said. */
  run: (...argv: string[]) => Promise<{ code: number; said: string }>;
}

export function project(env: NodeJS.ProcessEnv = process.env): Project {
  const root = tempFolder();
  mkdirSync(join(root, ".git"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs/design.md"), DESIGN);
  cpSync(RULES_FOLDER, join(root, "rules"), { recursive: true });
  return {
    root,
    env,
    async run(...argv) {
      const lines: string[] = [];
      const world = {
        cwd: root,
        env,
        now: () => new Date().toISOString(),
        say: (line: string) => lines.push(line),
      };
      const code = await main(argv, { tool: "A test", version: "0.0.0" }, world);
      return { code, said: lines.join("\n") };
    },
  };
}

/** A bare Git repo of rules that only this person's own Git settings can reach. */
export function privateRepo(address: string) {
  const folder = tempFolder();
  const work = join(folder, "work");
  cpSync(RULES_FOLDER, work, { recursive: true });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: work, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const commit = () => {
    git("add", "-A");
    git("-c", "user.name=T", "-c", "user.email=t@example.com", "commit", "-qm", "Rules");
    git("push", "-q", "../rules.git", "HEAD:main");
    return git("rev-parse", "HEAD").trim();
  };
  git("init", "-q", "-b", "main");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", join(folder, "rules.git")]);
  const settings = join(folder, "gitconfig");
  writeFileSync(settings, `[url "${join(folder, "rules.git")}"]\n\tinsteadOf = ${address}\n`);
  return {
    work,
    commit,
    first: commit(),
    env: { ...process.env, GIT_CONFIG_GLOBAL: settings, GIT_CONFIG_NOSYSTEM: "1" },
  };
}

const problem = (over: Partial<NewFinding>): NewFinding => ({
  title: "Names go overseas",
  rule: "STD-901",
  where: "Data, text sent to the model",
  evidence: {
    kind: "quoted",
    quote: "Not kept by the model host, which is in the United States",
  },
  level: "high",
  why: "Personal data leaves the home region.",
  fix: "Use a model in the home region.",
  ...over,
});

/** Two architects find the same problem, one finds another, and one finds none. */
export const standIns = (rules: readonly Rule[]): Record<string, Answers> => ({
  [CHIEF]: (given) => (given.part("task").startsWith("Plan") ? planFor(rules) : joinByRule(given)),
  "enterprise-architect": () => ({
    findings: [],
    checked: "Every principle.",
    noProblems: true,
  }),
  "domain-architect": () => found(problem({})),
  "security-architect": () => found(problem({ title: "The model is overseas", why: "It leaves." })),
  "solution-architect": () => ({
    ...found(
      problem({
        title: "The reason for the model isn't given",
        rule: "PRI-903",
        level: "medium",
        where: "The whole design",
        evidence: { kind: "worked-out", reasoning: "I looked for options and found no reasons." },
      }),
    ),
    tradeOffs: [{ option: "A model overseas", chosen: true, why: "It was ready first." }],
  }),
});

export interface HandedOut {
  step: string;
  agent: string;
  input: string;
  answer: string;
}
export const handedOut = (said: string): HandedOut[] =>
  [...said.matchAll(/- step: (.+)\n {2}agent: (.+)\n {2}input: (.+)\n {2}answer: (.+)/g)].map(
    ([, step = "", agent = "", input = "", answer = ""]) => ({ step, agent, input, answer }),
  );
export const runIn = (said: string): string => /^run: (.+)$/m.exec(said)?.[1] ?? "";

/** Does what the skill tells a coding agent to do, until there's nothing left to hand out. */
export async function review(
  at: Pick<Project, "run">,
  design: string[],
  answers: Record<string, Answers>,
): Promise<{ code: number; said: string }> {
  let last = await at.run("start", ...design);
  const run = runIn(last.said);
  for (let turns = 0; turns < 20; turns++) {
    const [next] = handedOut(last.said);
    if (!next || last.code !== 0) return last;
    const given = givenIn("", readFileSync(next.input, "utf8"));
    writeFileSync(
      next.answer,
      JSON.stringify(handedIn(await answers[next.agent]?.(given, turns), ruleIds(given))),
    );
    last = await at.run("hand-in", "--run", run, "--step", next.step, "--model", "stand-in");
    if (last.code !== 0) return last;
  }
  throw new Error("The review never ended.");
}
