import { readFileSync } from "node:fs";
import {
  type Agent,
  agentCalled,
  type AgentRun,
  type LanguageModel,
  runAgent,
} from "@arch-desk/engine";
import { LevelSchema, Line, Paragraph } from "@arch-desk/schemas";
import { z } from "zod";
import type { GateFinding, GateResult } from "./gates.ts";
import { type AppFile, CODE_PATH, CodeFile, TEMPLATE, TEST_PATH, TestFile } from "./workspace.ts";

// The four agents. None of them has a tool: each is handed text and hands text back, in a set shape
// that code checks. Code writes the files, runs the gates and merges.

export const FACTORY_AGENTS = ["planner", "builder", "verifier", "gatekeeper"] as const;
export type FactoryAgent = (typeof FACTORY_AGENTS)[number];

export interface MustHave {
  n: number;
  text: string;
}
/** What a build starts from: the signed design's own words. */
export interface Spec {
  name: string;
  /** The problem and the outcome the sponsor backed. */
  intent: string;
  spec: string;
  musts: readonly MustHave[];
  /** The threats in the design's threat model, when it has one. */
  threats: readonly { id: string; title: string; level: string; where: string }[];
}

const PlannedIssue = z.strictObject({
  title: Line,
  does: z
    .string()
    .min(20)
    .max(6000)
    .describe("What a person can do once it's built, the paths it adds and the records it keeps."),
  musts: z.array(z.number().int().positive()).max(40).describe("The numbers of its must-haves."),
  touches: z
    .array(z.enum(["access", "secrets"]))
    .max(2)
    .describe("Whether it decides who can do or see something, or handles a secret."),
});
export type PlannedIssue = z.infer<typeof PlannedIssue>;

const planSchema = (musts: readonly MustHave[]) =>
  z
    .strictObject({ summary: Paragraph, issues: z.array(PlannedIssue).min(1).max(10) })
    .superRefine(({ issues }, ctx) => {
      const given = issues.flatMap((each) => each.musts);
      for (const { n } of musts) {
        const times = given.filter((each) => each === n).length;
        if (times !== 1) {
          ctx.addIssue({
            code: "custom",
            message: `Must-have ${String(n)} is in ${String(times)} issues. Put it in exactly one.`,
          });
        }
      }
      for (const n of given) {
        if (!musts.some((each) => each.n === n)) {
          ctx.addIssue({ code: "custom", message: `There's no must-have ${String(n)}.` });
        }
      }
    });
export type Plan = z.infer<ReturnType<typeof planSchema>>;

const written = (file: z.ZodType<AppFile>, path: RegExp) =>
  z
    .strictObject({
      files: z.array(file).max(20),
      removed: z.array(z.string().regex(path)).max(20),
      note: Paragraph,
    })
    .refine(({ files }) => new Set(files.map((each) => each.path)).size === files.length, {
      message: "Hand over each file once.",
    });
const CodeWritten = written(CodeFile, CODE_PATH);
const TestsWritten = written(TestFile, TEST_PATH);
export type Written = z.infer<typeof CodeWritten>;

const same = (text: string) => text.replace(/\s+/g, " ").trim();
/** Where a line is, or null when no file has it. */
export function findLine(files: readonly AppFile[], path: string, quote: string): number | null {
  const wanted = same(quote);
  const file = files.find((each) => each.path === path);
  if (!file || !wanted) return null;
  const lines = file.text.split("\n");
  const at = lines.findIndex((each) => same(each).includes(wanted));
  if (at >= 0) return at + 1;
  // A quote that runs over a few lines counts from its first.
  if (!same(file.text).includes(wanted)) return null;
  const first = lines.findIndex((each) => same(each).length > 3 && wanted.startsWith(same(each)));
  return first < 0 ? 1 : first + 1;
}

const reviewSchema = (files: readonly AppFile[], threats: Spec["threats"]) => {
  const Quoted = { path: z.string(), quote: z.string().min(1).max(1000) };
  const real = ({ path, quote }: { path: string; quote: string }) =>
    findLine(files, path, quote) !== null;
  const says = "Copy the line exactly from the file you name.";
  return z
    .strictObject({
      summary: Paragraph,
      findings: z
        .array(
          z
            .strictObject({
              title: Line,
              level: LevelSchema,
              ...Quoted,
              how: Paragraph.describe("How someone would use it."),
              fix: Paragraph,
            })
            .refine(real, says),
        )
        .max(20),
      threats: z.array(
        z
          .strictObject({
            id: z.string(),
            dealtWith: z.enum(["yes", "no", "not in this change"]),
            at: z.strictObject(Quoted).nullable().describe("The line that deals with it, or null."),
            why: Paragraph,
          })
          .refine(({ dealtWith, at }) => dealtWith !== "yes" || (at !== null && real(at)), says),
      ),
    })
    .superRefine((answer, ctx) => {
      const named = answer.threats
        .map((each) => each.id)
        .sort()
        .join();
      if (
        named !==
        threats
          .map((each) => each.id)
          .sort()
          .join()
      ) {
        ctx.addIssue({ code: "custom", message: "Answer for each threat you were given, once." });
      }
    });
};
export type Review = z.infer<ReturnType<typeof reviewSchema>>;

const appGuide = readFileSync(`${TEMPLATE}README.md`, "utf8");
const pageKit = readFileSync(`${TEMPLATE}lib/page.js`, "utf8");
const GUIDE = `${appGuide}\n\nlib/page.js, which you can't change:\n\n${pageKit}`;

const fileText = (files: readonly AppFile[]) =>
  files.length ? files.map(({ path, text }) => `=== ${path}\n${text}`).join("\n\n") : "None yet.";
const mustText = (musts: readonly MustHave[]) =>
  musts.length ? musts.map(({ n, text }) => `${String(n)}. ${text}`).join("\n") : "None.";
const issueText = (issue: PlannedIssue) =>
  `${issue.title}\n\n${issue.does}\n\nIts must-haves: ${issue.musts.join(", ") || "none"}`;
export const problemText = (gates: readonly GateResult[], said: string | null = null) =>
  [
    ...(said ? [`A reviewer sent it back: ${said}`] : []),
    ...gates
      .filter(({ passed }) => !passed)
      .flatMap(({ problem, findings }) => [
        ...(problem ? [problem] : []),
        ...findings.map((each) => `${each.level}, ${each.where}: ${each.title}. ${each.detail}`),
      ]),
  ].join("\n\n") || "None.";

export interface AgentCall {
  /** The model each agent runs on. */
  modelFor: (agent: Agent) => LanguageModel;
  signal?: AbortSignal;
  /** Which version of an agent to use. Left out, the newest. */
  agentFor?: (name: FactoryAgent) => Agent;
}
const agentOf = (name: FactoryAgent, call: AgentCall) => call.agentFor?.(name) ?? agentCalled(name);

export function planBuild(spec: Spec, call: AgentCall): Promise<AgentRun<Plan>> {
  const agent = agentOf("planner", call);
  return runAgent({
    agent,
    model: call.modelFor(agent),
    signal: call.signal,
    input: {
      intent: spec.intent,
      spec: spec.spec,
      "must-haves": mustText(spec.musts),
      "app-guide": GUIDE,
    },
    output: planSchema(spec.musts),
  });
}

interface Work {
  spec: Spec;
  issue: PlannedIssue;
  files: readonly AppFile[];
  problems: string;
}
export function writeCode(work: Work, call: AgentCall): Promise<AgentRun<Written>> {
  const agent = agentOf("builder", call);
  return runAgent({
    agent,
    model: call.modelFor(agent),
    signal: call.signal,
    input: {
      issue: issueText(work.issue),
      spec: work.spec.spec,
      "app-guide": GUIDE,
      files: fileText(work.files),
      problems: work.problems,
    },
    output: CodeWritten,
  });
}

export function writeTests(work: Work, call: AgentCall): Promise<AgentRun<Written>> {
  const agent = agentOf("verifier", call);
  return runAgent({
    agent,
    model: call.modelFor(agent),
    signal: call.signal,
    input: {
      issue: issueText(work.issue),
      "must-haves": mustText(work.spec.musts.filter(({ n }) => work.issue.musts.includes(n))),
      spec: work.spec.spec,
      "app-guide": GUIDE,
      files: fileText(work.files),
      problems: work.problems,
    },
    output: TestsWritten,
  });
}

export function reviewChange(
  given: {
    spec: Spec;
    title: string;
    diff: string;
    files: readonly AppFile[];
    scans: readonly GateResult[];
  },
  call: AgentCall,
): Promise<AgentRun<Review>> {
  const agent = agentOf("gatekeeper", call);
  const { spec, files } = given;
  return runAgent({
    agent,
    model: call.modelFor(agent),
    signal: call.signal,
    input: {
      change: `${given.title}\n\n${given.diff.slice(0, 200_000)}`,
      files: fileText(files),
      "must-haves": mustText(spec.musts),
      threats: spec.threats.length
        ? spec.threats
            .map((each) => `${each.id}, ${each.level}: ${each.title}. ${each.where}`)
            .join("\n")
        : "None were given.",
      scans: given.scans
        .map(({ gate, passed, covered, findings }) =>
          `${gate}: ${passed ? "passed" : "failed"}. ${covered} ${findings.map((each) => `${each.level}, ${each.where}: ${each.title}`).join("; ")}`.trim(),
        )
        .join("\n"),
      "app-guide": GUIDE,
    },
    output: reviewSchema(files, spec.threats),
  });
}

/** A review's findings in the gate's own shape. On the whole app, a high threat left open counts. */
export const reviewFindings = (
  review: Review,
  files: readonly AppFile[],
  threats: Spec["threats"],
  whole: boolean,
): GateFinding[] => [
  ...review.findings.map(({ title, level, path, quote, how, fix }) => ({
    title,
    level,
    where: `${path}:${String(findLine(files, path, quote) ?? 1)}`,
    detail: `${how} ${fix}`,
    rule: "gatekeeper",
  })),
  ...(whole
    ? review.threats.flatMap(({ id, dealtWith, why }) => {
        const threat = threats.find((each) => each.id === id);
        return threat && dealtWith !== "yes"
          ? [
              {
                title: `${id} isn't dealt with in the code: ${threat.title}`.slice(0, 300),
                // The code isn't where every threat is stopped, so a person decides on the rest.
                level:
                  dealtWith === "no" && threat.level === "high"
                    ? ("high" as const)
                    : ("medium" as const),
                where: "threat model",
                detail: why,
                rule: id,
              },
            ]
          : [];
      })
    : []),
];
