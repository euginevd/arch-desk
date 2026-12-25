import { architect, askAboutFinding, type ReviewedDesign } from "@arch-desk/architecture";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import { type Finding, FindingSchema, type NewFinding, type Rule } from "@arch-desk/schemas";
import { loadDesigns, loadEvalRules } from "../load.ts";
import { designOf } from "../run.ts";
import type { FindingCase } from "./cases.ts";

// Asks a reviewer about a finding with the same call the app makes, and the same checks on what
// comes back.

/** One question, with everything the reviewer was given and what it said. */
export interface AskedFinding {
  asked: FindingCase;
  finding: NewFinding;
  rule: Rule;
  design: ReviewedDesign;
  answer: string | null;
  problem: string | null;
}
export type Ready = Omit<AskedFinding, "answer" | "problem">;

/** Finds each case's design, finding and rule. Throws when one isn't there. */
export async function readyToAsk(cases: readonly FindingCase[]): Promise<Ready[]> {
  // The held-back designs stay out, even for the cases that are held back here.
  const designs = loadDesigns();
  const { rules } = await loadEvalRules();
  return cases.map((asked) => {
    const design = designs.find((each) => each.slug === asked.design);
    const version = design?.versions[0];
    const planted = version?.problems.find((each) => each.id === asked.finding);
    const found = typeof asked.finding === "string" ? planted : asked.finding;
    const rule = rules.find((each) => each.id === found?.rule);
    if (!design || !version || !found || !rule) {
      throw new Error(`${asked.id}: its design, finding or rule isn't there`);
    }
    const { title, where, evidence, level, why, fix } = found;
    return {
      ...{ asked, rule, design: designOf(design, version) },
      finding: { title, rule: rule.id, where, evidence, level, why, fix },
    };
  });
}

const whole = ({ asked, finding }: Ready): Finding => {
  const agent = architect(asked.agent).ref;
  const { level, why, evidence } = finding;
  return FindingSchema.parse({
    ...finding,
    id: "F-1",
    raisedBy: [agent],
    reasons: [{ agent, level, why, evidence }],
    ...{ status: "open", fixedAt: null, exceptionId: null },
  });
};

export async function askReviewers(options: {
  cases: readonly FindingCase[];
  modelFor: (agent: Agent) => LanguageModel;
  onDone?: (id: string, problem: string | null) => void;
  atOnce?: number;
}): Promise<AskedFinding[]> {
  const { cases, modelFor, onDone, atOnce = 4 } = options;
  const queue = await readyToAsk(cases);
  const done: AskedFinding[] = [];
  const worker = async () => {
    for (let each = queue.shift(); each; each = queue.shift()) {
      const { asked, rule, design } = each;
      const { agent: name, about, question } = asked;
      const run = await askAboutFinding({
        ...{ name, about, question, rule, design, modelFor },
        finding: whole(each),
      });
      const problem = run.ok ? null : run.problem;
      done.push({ ...each, answer: run.ok ? run.answer : null, problem });
      onDone?.(asked.id, problem);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return done;
}
