import { quoteIsIn } from "@arch-desk/checks";
import {
  type Answer,
  AnswerSchema,
  type Finding,
  higher,
  type Level,
  Line,
  type NewFinding,
  NewFindingSchema,
  Paragraph,
  type Rule,
  RuleIdSchema,
} from "@arch-desk/schemas";
import { z } from "zod";
import { type Architect, ARCHITECTS } from "./team.ts";

// The shape of each handoff, with the checks code makes before the next step sees it
// (docs/ai-reviewers.md 2.2). An agent that gets one wrong is told what's wrong and can fix it
// inside its own limits.

/** A finding with a name for the draft to point at, such as security-architect/1. */
export interface RaisedFinding extends NewFinding {
  ref: string;
  /** The agent and its version. */
  by: string;
}

/**
 * What an architect hands in: an answer for every rule it was given, then the findings. Going rule
 * by rule makes it look for the design's own words before it calls anything a problem.
 */
export const HandInSchema = z.strictObject({
  rules: z.array(
    z.strictObject({
      rule: RuleIdSchema,
      words: Paragraph.describe(
        "The design's own words on what this rule asks for, copied. If there are none, say Nothing.",
      ),
      verdict: z
        .enum(["met", "broken", "not-said"])
        .describe(
          "broken: the words, or a sum on the design's own numbers, show the design does what the rule forbids. not-said: what you were given is silent, or you'd have to guess.",
        ),
    }),
  ),
  findings: z
    .array(
      z.strictObject({
        ...NewFindingSchema.shape,
        otherSide: Paragraph.describe(
          "The project team's best answer to this finding, using what the design says.",
        ),
        stands: z.boolean().describe("False when that answer holds, even in part."),
      }),
    )
    .max(40),
  tradeOffs: AnswerSchema.shape.tradeOffs,
});
export type HandIn = z.infer<typeof HandInSchema>;

/** What one architect hands in, checked against the rules and the words it was given. */
export function handInSchema(given: { rules: readonly Rule[]; text: string }): z.ZodType<HandIn> {
  const rules = new Map(given.rules.map((rule) => [rule.id, rule]));
  return HandInSchema.superRefine((handIn, c) => {
    const verdicts = new Map(handIn.rules.map((each) => [each.rule, each.verdict]));
    const missing = [...rules.keys()].filter((id) => !verdicts.has(id));
    if (missing.length) {
      c.addIssue({
        code: "custom",
        path: ["rules"],
        message: `Give a verdict on every rule. Missing: ${missing.join(", ")}.`,
      });
    }
    for (const [id, verdict] of verdicts) {
      if (verdict === "broken" && !handIn.findings.some((each) => each.rule === id)) {
        c.addIssue({
          code: "custom",
          path: ["findings"],
          message: `${id} is marked broken, so write its finding.`,
        });
      }
    }
    handIn.findings.forEach((finding, i) => {
      const say = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: ["findings", i, path], message });
      };
      const rule = rules.get(finding.rule);
      if (!rule) {
        say("rule", `${finding.rule} isn't one of the rules you were given.`);
      } else if (verdicts.get(rule.id) !== "broken") {
        say("rule", `You didn't mark ${rule.id} broken, so it can't have a finding.`);
      } else if (rule.strength === "must" && finding.level !== "high") {
        say(
          "level",
          `${rule.id} is a must rule, so breaking it is high. If the design meets it, take the finding out.`,
        );
      }
      if (finding.evidence.kind === "quoted" && !quoteIsIn(given.text, finding.evidence.quote)) {
        say(
          "evidence",
          "These words aren't in what you were given. Copy one passage exactly, or mark it worked-out.",
        );
      }
    });
  });
}

/** The answer the review keeps. A finding its own architect argued away is left out, and named. */
export function toAnswer({ rules, findings, tradeOffs }: HandIn): Answer {
  const kept = findings.filter((each) => each.stands);
  const ids = (verdict: HandIn["rules"][number]["verdict"]) =>
    rules.filter((each) => each.verdict === verdict).map((each) => each.rule);
  const dropped = findings.filter((each) => !each.stands);
  const [met, silent] = [ids("met"), ids("not-said")];
  const checked = [
    met.length ? `Met: ${met.join(", ")}.` : "",
    kept.length ? `Broken: ${[...new Set(kept.map((each) => each.rule))].join(", ")}.` : "",
    silent.length ? `The parts it read don't say: ${silent.join(", ")}.` : "",
    ...dropped.map((each) => `Looked at and let go: ${each.rule}, ${each.title}.`),
  ].filter(Boolean);
  return AnswerSchema.parse({
    findings: kept.map(({ title, rule, where, evidence, level, why, fix }) => ({
      title,
      rule,
      where,
      evidence,
      level,
      why,
      fix,
    })),
    checked: checked.join(" ").slice(0, 4000) || "It had no rules to check.",
    noProblems: kept.length === 0,
    tradeOffs,
  });
}

/** What one reviewer said about each rule: `toAnswer`'s words, read back. */
export interface Verdicts {
  met: string[];
  broken: string[];
  /** The design was silent on it, or its answer to the finding held. */
  unclear: string[];
}

/** Reads the rules back out of an answer's `checked`. A rule it doesn't name has no verdict. */
export function verdictsIn(checked: string): Verdicts {
  const after = (start: string) => {
    const list = new RegExp(`(?:^|\\. )${start}: ([A-Z]+-\\d+(?:, [A-Z]+-\\d+)*)`).exec(checked);
    return list?.[1]?.split(", ") ?? [];
  };
  const letGo = [...checked.matchAll(/(?:^|\. )Looked at and let go: ([A-Z]+-\d+),/g)];
  const broken = after("Broken");
  return {
    met: after("Met"),
    broken,
    unclear: [
      ...after("The parts it read don't say"),
      // One finding on a rule can be let go while another stands.
      ...letGo.map((each) => each[1] ?? "").filter((id) => !broken.includes(id)),
    ],
  };
}

/** Who always checks each type of rule. The chief reviewer adds others where they can help. */
const USUAL: Record<Rule["type"], Architect> = {
  principle: "enterprise-architect",
  standard: "domain-architect",
  pattern: "solution-architect",
};

/** What the chief reviewer hands out: who checks which rules, and where to look. */
export type Plan = { agent: Architect; rules: string[]; focus: string }[];

export function planSchema(rules: readonly Rule[]) {
  const known = new Set(rules.map((rule) => rule.id));
  return z
    .strictObject({
      architects: z
        .array(
          z.strictObject({
            agent: z.enum(ARCHITECTS),
            rules: z.array(RuleIdSchema),
            focus: Paragraph,
          }),
        )
        .length(ARCHITECTS.length),
    })
    .superRefine(({ architects }, c) => {
      const missing = ARCHITECTS.filter((name) => !architects.some((each) => each.agent === name));
      if (missing.length) {
        c.addIssue({
          code: "custom",
          path: ["architects"],
          message: `Plan for each of the four once. Missing: ${missing.join(", ")}.`,
        });
      }
      const unknown = architects.flatMap((each) => each.rules.filter((id) => !known.has(id)));
      if (unknown.length) {
        c.addIssue({
          code: "custom",
          path: ["architects"],
          message: `There's no such rule: ${unknown.join(", ")}.`,
        });
      }
    });
}

/**
 * Makes sure nothing goes unchecked, whatever the chief reviewer hands out. The enterprise
 * architect always has every principle, the domain reviewer every standard and the solution
 * architect every pattern.
 */
export function complete(
  plan: z.infer<ReturnType<typeof planSchema>>,
  rules: readonly Rule[],
): Plan {
  return ARCHITECTS.map((agent) => {
    const own = plan.architects.find((each) => each.agent === agent);
    const has = new Set(own?.rules);
    const checks = rules.filter(({ id, type }) => has.has(id) || USUAL[type] === agent);
    return { agent, rules: checks.map((rule) => rule.id), focus: own?.focus ?? "" };
  });
}

/** A finding of the version before, for the chief reviewer to look for in this one. */
export type EarlierFinding = Pick<
  Finding,
  "id" | "title" | "rule" | "where" | "level" | "why" | "fix"
> & {
  /** The project team's note. The name says it's a claim, because the chief reviewer reads it. */
  projectTeamSaysItFixedThis?: string;
};

/** The highest level among these findings. */
export const highest = (findings: readonly { level: Level }[]): Level =>
  findings.reduce<Level>((level, each) => higher(level, each.level), "low");

/** How the chief reviewer joins the four answers. Code turns it into findings and a draft. */
export function joinSchema(given: {
  raised: readonly RaisedFinding[];
  earlier: readonly EarlierFinding[];
}) {
  const levels = new Map(given.raised.map((each) => [each.ref, each]));
  const ids = new Set(given.earlier.map((each) => each.id));
  return z
    .strictObject({
      summary: Paragraph,
      groups: z.array(
        z.strictObject({
          findings: z.array(z.string()).min(1),
          title: Line,
          where: Line,
          why: Paragraph,
          fix: Paragraph,
          /** Needed for a medium finding: what lets the design be signed with it open. */
          condition: z
            .strictObject({ text: Paragraph, owner: Line, days: z.number().int().min(1).max(365) })
            .nullable(),
        }),
      ),
      disagreements: z.array(
        z.strictObject({ findings: z.array(z.string()).min(1), text: Paragraph }),
      ),
      earlier: z.array(
        z.strictObject({
          id: z.string(),
          now: z.enum(["fixed", "still-there"]),
          /** The new finding that covers it, when an architect raised it again. */
          sameAs: z.string().nullable(),
          why: Paragraph,
        }),
      ),
    })
    .superRefine((join, c) => {
      const say = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      const used = join.groups.flatMap((group) => group.findings);
      const all = [
        ...used,
        ...join.disagreements.flatMap((each) => each.findings),
        ...join.earlier.flatMap((each) => each.sameAs ?? []),
      ];
      const unknown = all.filter((ref) => !levels.has(ref));
      if (unknown.length) say("groups", `There's no such finding: ${unknown.join(", ")}.`);
      const left = [...levels.keys()].filter((ref) => !used.includes(ref));
      if (left.length) say("groups", `Every finding goes in a group. Missing: ${left.join(", ")}.`);
      const twice = used.filter((ref, i) => used.indexOf(ref) !== i);
      if (twice.length) say("groups", `These are in two groups: ${twice.join(", ")}.`);
      for (const group of join.groups) {
        const own = group.findings.flatMap((ref) => levels.get(ref) ?? []);
        if (highest(own) === "medium" && !group.condition)
          say("groups", `"${group.title}" is medium, so it needs a condition.`);
      }
      const answered = join.earlier.map((each) => each.id);
      const missed = [...ids].filter((id) => !answered.includes(id));
      if (missed.length)
        say("earlier", `Say what happened to each earlier finding: ${missed.join(", ")}.`);
      if (answered.some((id) => !ids.has(id)) || new Set(answered).size !== answered.length)
        say("earlier", "List each earlier finding once, and no others.");
      const same = join.earlier.flatMap((each) => each.sameAs ?? []);
      if (join.earlier.some((each) => each.now === "fixed" && each.sameAs !== null))
        say("earlier", "A finding that's fixed isn't the same as one that's open now.");
      if (new Set(same.map((ref) => groupOf(join.groups, ref))).size !== same.length)
        say("earlier", "Two earlier findings can't be the same new one.");
    });
}
export type Join = z.infer<ReturnType<typeof joinSchema>>;

const groupOf = (groups: readonly { findings: string[] }[], ref: string) =>
  groups.findIndex((group) => group.findings.includes(ref));
