import {
  type Agent,
  agentCalled,
  type AgentRun,
  ASI_IDS,
  type AsiId,
  type LanguageModel,
  MAESTRO_LAYERS,
  type MaestroLayer,
  runAgent,
} from "@arch-desk/engine";
import { quoteIsIn } from "@arch-desk/checks";
import {
  type Finding,
  type Level,
  LEVELS,
  LevelSchema,
  Line,
  Paragraph,
  type Rule,
  RuleIdSchema,
} from "@arch-desk/schemas";
import { z } from "zod";
import { ruleText } from "./handout.ts";
import { partsFor, type ReviewedDesign, textFor } from "./team.ts";

// The threat analyst's job (docs/ai-reviewers.md 5): a full threat model of a design that's been
// reviewed. The agent writes what it sees. Code checks that every quote is in the design, that
// every id is a real one, and that no finding was left out. It also works out each level.

export const MODELLER = "threat-analyst";
/** Its findings go into the model, and it reads the same parts of the design. */
export const FOUND_BY = "security-architect";

const layers = Object.keys(MAESTRO_LAYERS).map(Number);
const MaestroSchema = z
  .number()
  .int()
  .refine((layer): layer is MaestroLayer => layers.includes(layer), "MAESTRO has layers 1 to 7.");

const Quote = Paragraph.describe("Words copied exactly from the diagram or the data.");
const id = (letter: string) =>
  z
    .string()
    .regex(new RegExp(`^${letter}[1-9]\\d?$`), `Number them ${letter}1, ${letter}2 and on.`);

const AssetSchema = z.strictObject({
  id: id("A"),
  name: Line,
  why: Paragraph.describe("Why it's worth protecting."),
  quote: Quote,
});
const BoundarySchema = z.strictObject({
  id: id("B"),
  name: Line,
  crosses: Paragraph.describe("What crosses it, and who is trusted on each side."),
  quote: Quote,
});
const FlowSchema = z.strictObject({
  id: id("D"),
  from: Line,
  to: Line,
  carries: Line.describe("What moves."),
  boundary: z.string().nullable().describe("The id of the trust boundary it crosses, or null."),
  quote: Quote,
});
const ThreatSchema = z.strictObject({
  title: Line,
  at: z
    .array(z.string())
    .min(1)
    .max(8)
    .describe("The ids of the assets, boundaries and flows it's about."),
  quote: Quote,
  how: Paragraph.describe("How it happens in this design."),
  likelihood: LevelSchema,
  impact: LevelSchema,
  stops: z
    .array(z.strictObject({ control: Line, quote: Quote }))
    .max(8)
    .describe("Each control the design's own words show. Empty when they show none."),
  missing: Paragraph.nullable().describe("What would close it, or null when enough is there."),
  rule: RuleIdSchema.nullable(),
  findings: z.array(z.string()).max(20).describe("The ids of the findings it covers."),
  test: Paragraph.describe("What a tester does, and what they'd see either way."),
  owasp: z.enum(ASI_IDS).nullable(),
  maestro: MaestroSchema.nullable(),
});

/** More than this and nobody reads them all. A model that's already saved can have more. */
const MOST_THREATS = 15;

const AnswerShape = z.strictObject({
  summary: Paragraph,
  assets: z.array(AssetSchema).min(1).max(30),
  boundaries: z.array(BoundarySchema).max(20),
  flows: z.array(FlowSchema).min(1).max(40),
  threats: z.array(ThreatSchema).min(1).max(MOST_THREATS),
});
/** What the agent hands in. */
export type ThreatModelAnswer = z.infer<typeof AnswerShape>;

/** A threat model as it's kept: the agent's words, with the ids and levels code gave. */
export const ThreatModelSchema = AnswerShape.extend({
  /** Highest level first. */
  threats: z
    .array(
      ThreatSchema.extend({
        id: z.string().regex(/^T-\d{2}$/),
        /** The names of the parts it's about, in words. */
        where: z.string().min(1),
        level: LevelSchema,
      }),
    )
    .min(1),
});
export type ThreatModel = z.infer<typeof ThreatModelSchema>;
export type ModelledThreat = ThreatModel["threats"][number];

/** What a tester needs of one threat. go-live testing builds its test plan from these. */
export interface DesignThreat {
  id: string;
  title: string;
  where: string;
  level: Level;
  howToTest: string;
  /** Null when it isn't a threat to an AI model or an agent, or nothing on the list fits. */
  owasp: AsiId | null;
  maestro: MaestroLayer | null;
}

/**
 * The level of a threat from how likely it is and how bad it would be. High takes one high and at
 * least a medium. Two lows, or a low and a medium, is low.
 */
export function threatLevel(likelihood: Level, impact: Level): Level {
  const points = [likelihood, impact].reduce((sum, each) => sum + 2 - LEVELS.indexOf(each), 0);
  return points >= 3 ? "high" : points === 2 ? "medium" : "low";
}

/** The findings a threat model has to cover: the security reviewer's own, unless they're fixed. */
export const findingsToModel = (findings: readonly Finding[]): Finding[] =>
  findings.filter(
    (each) =>
      each.status !== "fixed" && each.raisedBy.some((ref) => ref.startsWith(`${FOUND_BY}@`)),
  );

/** The answer's shape, with every reference in it checked against what the agent was given. */
export function threatModelSchema(given: {
  text: string;
  rules: readonly Rule[];
  findings: readonly Pick<Finding, "id">[];
}): z.ZodType<ThreatModelAnswer> {
  const rules = new Set(given.rules.map((rule) => rule.id));
  const findings = new Set(given.findings.map((each) => each.id));
  return AnswerShape.superRefine((model, c) => {
    const say = (path: (string | number)[], message: string) => {
      c.addIssue({ code: "custom", path, message });
    };
    const quoted = (path: (string | number)[], quote: string) => {
      if (!quoteIsIn(given.text, quote)) {
        say(path, "These words aren't in the diagram or the data. Copy one passage exactly.");
      }
    };
    const known = new Set<string>();
    for (const part of ["assets", "boundaries", "flows"] as const) {
      model[part].forEach((each, i) => {
        if (known.has(each.id)) say([part, i, "id"], `${each.id} is used twice.`);
        known.add(each.id);
        quoted([part, i, "quote"], each.quote);
      });
    }
    const boundaries = new Set(model.boundaries.map((each) => each.id));
    model.flows.forEach((flow, i) => {
      if (flow.boundary !== null && !boundaries.has(flow.boundary)) {
        say(["flows", i, "boundary"], `There's no boundary ${flow.boundary}.`);
      }
    });
    model.threats.forEach((threat, i) => {
      const lost = threat.at.filter((each) => !known.has(each));
      if (lost.length) {
        say(["threats", i, "at"], `There's no such asset, boundary or flow: ${lost.join(", ")}.`);
      }
      quoted(["threats", i, "quote"], threat.quote);
      threat.stops.forEach((stop, j) => {
        quoted(["threats", i, "stops", j, "quote"], stop.quote);
      });
      if (threat.rule !== null && !rules.has(threat.rule)) {
        say(["threats", i, "rule"], `${threat.rule} isn't one of the rules you were given.`);
      }
      const strange = threat.findings.filter((each) => !findings.has(each));
      if (strange.length) {
        say(["threats", i, "findings"], `There's no such finding: ${strange.join(", ")}.`);
      }
    });
    const covered = new Set(model.threats.flatMap((each) => each.findings));
    const left = [...findings].filter((each) => !covered.has(each));
    if (left.length) {
      say(["threats"], `Every finding goes in a threat. Missing: ${left.join(", ")}.`);
    }
  });
}

/** Gives each threat its level, its place in words and its number. */
export function toThreatModel(answer: ThreatModelAnswer): ThreatModel {
  const names = new Map([
    ...[...answer.assets, ...answer.boundaries].map((each) => [each.id, each.name] as const),
    ...answer.flows.map((each) => [each.id, `${each.from} to ${each.to}`] as const),
  ]);
  const threats = answer.threats
    .map((threat) => ({ ...threat, level: threatLevel(threat.likelihood, threat.impact) }))
    .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
    .map((threat, i) => ({
      ...threat,
      id: `T-${String(i + 1).padStart(2, "0")}`,
      where: [...new Set(threat.at.map((each) => names.get(each) ?? each))].join("; "),
    }));
  return ThreatModelSchema.parse({ ...answer, threats });
}

/** The threats alone, the way another team needs them. */
export const threatsIn = (model: ThreatModel): DesignThreat[] =>
  model.threats.map(({ id, title, where, level, test, owasp, maestro }) => ({
    id,
    title,
    where,
    level,
    howToTest: test,
    owasp,
    maestro,
  }));

export const threatModeller = (): Agent => agentCalled(MODELLER);

/** One threat model of one design. */
export async function modelThreats(given: {
  agent: Agent;
  design: ReviewedDesign;
  /** The rules the review gave the security reviewer. */
  rules: readonly Rule[];
  /** From findingsToModel. */
  findings: readonly Finding[];
  model: LanguageModel;
  signal?: AbortSignal;
}): Promise<AgentRun<ThreatModel>> {
  const { agent, design, rules, findings, model, signal } = given;
  const run = await runAgent({
    agent,
    model,
    signal,
    input: {
      ...partsFor(FOUND_BY, design),
      rules: ruleText(rules) || "None.",
      findings: findings.length
        ? findings.map(({ id, title, rule, where, level, why, fix }) => ({
            ...{ id, title, rule, where, level, why, fix },
          }))
        : "None are open.",
    },
    output: threatModelSchema({ text: textFor(FOUND_BY, design), rules, findings }),
  });
  return run.ok ? { ...run, answer: toThreatModel(run.answer) } : run;
}
