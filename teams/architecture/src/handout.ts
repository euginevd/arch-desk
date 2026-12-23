import type { Answer, Brief, Finding, Rule } from "@arch-desk/schemas";
import type { EarlierFinding, Join, Plan, RaisedFinding } from "./answers.ts";
import { type Drafted, draftFrom } from "./draft.ts";
import { type Architect, architect, partNames, partsFor, type ReviewedDesign } from "./team.ts";

// What each step is handed, and how the answers become a draft. No model is called here. The app
// and the skills both use it, so an agent gets the same work, and its answer the same treatment,
// in either one.

/** One architect's answer, with the agent and version that gave it. */
export interface PartAnswer {
  name: Architect;
  agent: string;
  answer: Answer;
}

/** The rules as an agent reads them. */
export const ruleText = (rules: readonly Rule[]): string =>
  rules
    .map((rule) =>
      [
        `${rule.id}: ${rule.name} (${rule.type}, ${rule.strength}, owned by ${rule.owner})`,
        rule.text,
        `Why: ${rule.why}`,
        ...(rule.forProject ? [`For a project: ${rule.forProject}`] : []),
        `Passes: ${rule.passes}`,
        `Fails: ${rule.fails}`,
      ].join("\n"),
    )
    .join("\n\n");

const chiefInput = (
  task: string,
  design: ReviewedDesign,
  rules: string,
  findings: unknown,
  past: readonly string[] = [],
): Record<string, unknown> => ({
  task,
  design: design.text,
  rules,
  findings,
  "past-decisions": past.length ? past.join("\n\n") : "None.",
});

export const planInput = (design: ReviewedDesign, rules: readonly Rule[]) =>
  chiefInput("Plan the review.", design, ruleText(rules), "None yet.");

/** The rules one architect was given, out of the whole set. */
export const rulesFor = (brief: { rules: readonly string[] }, rules: readonly Rule[]): Rule[] =>
  rules.filter((rule) => brief.rules.includes(rule.id));

export const partInput = (given: {
  name: Architect;
  design: ReviewedDesign;
  rules: readonly Rule[];
  focus: string;
}): Record<string, unknown> => ({
  brief: given.focus,
  ...partsFor(given.name, given.design),
  rules: ruleText(given.rules),
});

/** Every finding of the four, named so the draft can point at it. */
export const raisedIn = (answers: readonly PartAnswer[]): RaisedFinding[] =>
  answers.flatMap(({ name, agent, answer }) =>
    answer.findings.map((finding, i) => ({
      ref: `${name}/${String(i + 1)}`,
      by: agent,
      ...finding,
    })),
  );

export function joinInput(given: {
  design: ReviewedDesign;
  rules: readonly Rule[];
  answers: readonly PartAnswer[];
  earlier: readonly Finding[];
  /** What the project team says it fixed, by the finding's id. */
  claims?: Readonly<Record<string, string>>;
  decisions?: readonly string[];
}): Record<string, unknown> {
  const { design, rules, answers, earlier, claims = {} } = given;
  const raised = raisedIn(answers);
  const named = new Set([...raised, ...earlier].map((each) => each.rule));
  return chiefInput(
    "Write the decision record.",
    design,
    ruleText(rules.filter((rule) => named.has(rule.id))) || "None were broken.",
    {
      raised,
      checked: answers.map(({ name, answer }) => ({ architect: name, said: answer.checked })),
      earlier: earlier.map(({ id, title, rule, where, level, why, fix }): EarlierFinding => ({
        id,
        title,
        rule,
        where,
        level,
        why,
        fix,
        ...(claims[id] ? { projectTeamSaysItFixedThis: claims[id] } : {}),
      })),
    },
    given.decisions,
  );
}

export const briefsFrom = (plan: Plan, design: ReviewedDesign): Brief[] =>
  plan.map(({ agent, rules, focus }) => ({
    agent: architect(agent).ref,
    design: { id: design.id, version: design.version },
    parts: partNames(agent),
    rules,
    focus,
  }));

/** The findings, their levels, the result and the draft, worked out from the answers. */
export const draftedFrom = (given: {
  answers: readonly PartAnswer[];
  join: Join;
  earlier: readonly Finding[];
  draftedBy: string;
  at: string;
}): Drafted =>
  draftFrom({
    join: given.join,
    raised: raisedIn(given.answers),
    earlier: given.earlier,
    tradeOffs: given.answers.flatMap(({ answer }) => answer.tradeOffs),
    draftedBy: given.draftedBy,
    at: given.at,
  });
