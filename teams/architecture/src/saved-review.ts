import { createHash } from "node:crypto";
import { quoteIsIn } from "@arch-desk/checks";
import { type Agent, rulesFingerprint } from "@arch-desk/engine";
import {
  AgentRefSchema,
  BriefSchema,
  DecisionRecordSchema,
  DesignSchema,
  FindingSchema,
  Line,
  type Rule,
  RulesVersionSchema,
  TimeSchema,
} from "@arch-desk/schemas";
import { z } from "zod";
import {
  type HandIn,
  HandInSchema,
  handInSchema,
  type Join,
  joinSchema,
  planSchema,
  toAnswer,
} from "./answers.ts";
import { briefsFrom, draftedFrom, type PartAnswer, raisedIn, rulesFor } from "./handout.ts";
import { ARCHITECTS, architect, CHIEF, type ReviewedDesign, textFor } from "./team.ts";

// The review a coding agent saves beside a design, as review.json. The app loads it so a named
// architect can sign. It's a file anyone could edit, so it carries every answer, and the app works
// the findings and the draft out again instead of believing them.

export const SAVED_REVIEW = { format: "arch-desk-review", formatVersion: 1 } as const;

const Sha = z.string().regex(/^[0-9a-f]{64}$/);
/** What it took to get one answer. */
const Step = {
  agent: AgentRefSchema,
  /** The model's name, as the coding agent gave it. Nothing here can check it. */
  model: Line,
  attempts: z.number().int().min(1).max(2),
  at: TimeSchema,
};

export const SavedReviewSchema = z.strictObject({
  format: z.literal(SAVED_REVIEW.format),
  formatVersion: z.literal(SAVED_REVIEW.formatVersion),
  /** Always a draft. Only the app can sign one. */
  status: z.literal("draft"),
  madeWith: z.strictObject({ tool: Line, version: Line }),
  startedAt: TimeSchema,
  design: z.strictObject({
    ...DesignSchema.pick({ id: true, name: true, version: true, parts: true, text: true }).shape,
    kind: z.enum(["document", "diagram"]),
    files: z.array(Line).min(1),
    /** The fingerprint of `text`, made the same way as the app's. */
    sha256: Sha,
  }),
  rules: z.strictObject({
    ...RulesVersionSchema.shape,
    branch: Line.nullable(),
    fingerprint: Sha,
    count: z.number().int().positive(),
  }),
  /** Every agent that took part, with the fingerprint of its files. */
  agents: z.array(z.strictObject({ ref: AgentRefSchema, sha256: Sha })).min(1),
  models: z.array(Line).min(1),
  /** The last version's open findings, and what was decided. The chief architect saw both. */
  earlier: z.strictObject({ findings: z.array(FindingSchema), decisions: z.array(z.string()) }),
  /** As each agent handed it in, with its verdict on every rule. */
  answers: z.strictObject({
    plan: z.strictObject({ ...Step, answer: BriefSchema.array() }),
    architects: z.strictObject(
      Object.fromEntries(
        ARCHITECTS.map((name) => [name, z.strictObject({ ...Step, answer: HandInSchema })]),
      ) as Record<
        (typeof ARCHITECTS)[number],
        z.ZodObject<typeof Step & { answer: typeof HandInSchema }>
      >,
    ),
    /** Checked by joinSchema, which needs the findings it joins. */
    join: z.strictObject({ ...Step, answer: z.unknown() }),
  }),
  findings: z.array(FindingSchema),
  draft: z.strictObject({
    summary: DecisionRecordSchema.shape.summary,
    conditions: DecisionRecordSchema.shape.conditions,
    openPoints: DecisionRecordSchema.shape.openPoints,
    result: DecisionRecordSchema.shape.result,
    tradeOffs: DecisionRecordSchema.shape.tradeOffs,
    draftedBy: DecisionRecordSchema.shape.draftedBy,
    draftedAt: DecisionRecordSchema.shape.draftedAt,
  }),
  /** The fingerprint of everything above. It shows a damaged file, not who made it. */
  sha256: Sha,
});
export type SavedReview = z.infer<typeof SavedReviewSchema>;

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
/** One text for the same value, whatever order its fields are in. */
function steady(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(steady).join()}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const fields = Object.entries(value).filter(([, each]) => each !== undefined);
  return `{${fields
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, each]) => `${JSON.stringify(key)}:${steady(each)}`)
    .join()}}`;
}
const fingerprint = (review: Omit<SavedReview, "sha256">) => sha256(steady(review));

interface StepTaken<T> {
  answer: T;
  agent: string;
  model: string;
  attempts: number;
  at: string;
}

export interface FinishedReview {
  madeWith: SavedReview["madeWith"];
  startedAt: string;
  design: ReviewedDesign & Pick<SavedReview["design"], "kind" | "files">;
  rules: readonly Rule[];
  /** Where the rules came from. */
  from: Omit<SavedReview["rules"], "fingerprint" | "count">;
  earlier: SavedReview["earlier"];
  plan: StepTaken<{ agent: (typeof ARCHITECTS)[number]; rules: string[]; focus: string }[]>;
  architects: Record<(typeof ARCHITECTS)[number], StepTaken<HandIn>>;
  join: StepTaken<Join>;
}

const partAnswers = (from: SavedReview["answers"]["architects"]): PartAnswer[] =>
  ARCHITECTS.map((name) => ({
    name,
    agent: from[name].agent,
    answer: toAnswer(from[name].answer),
  }));

/** Puts a finished review into the form that's saved. */
export function saveReview(given: FinishedReview): SavedReview {
  const { design, plan, architects, join } = given;
  const steps = [plan, ...ARCHITECTS.map((name) => architects[name]), join];
  const used: Agent[] = [CHIEF, ...ARCHITECTS].map((name) => architect(name as typeof CHIEF));
  const { findings, draft } = draftedFrom({
    answers: partAnswers(architects),
    join: join.answer,
    earlier: given.earlier.findings,
    draftedBy: join.agent,
    at: join.at,
  });
  const review: Omit<SavedReview, "sha256"> = {
    ...SAVED_REVIEW,
    status: "draft",
    madeWith: given.madeWith,
    startedAt: given.startedAt,
    design: { ...design, sha256: sha256(design.text) },
    rules: {
      ...given.from,
      fingerprint: rulesFingerprint(given.rules),
      count: given.rules.length,
    },
    agents: used.map(({ ref, hash }) => ({ ref, sha256: hash })),
    models: [...new Set(steps.map((step) => step.model))],
    earlier: given.earlier,
    answers: { plan: { ...plan, answer: briefsFrom(plan.answer, design) }, architects, join },
    findings,
    draft,
  };
  return SavedReviewSchema.parse({ ...review, sha256: fingerprint(review) });
}

export type CheckedReview = { ok: true; review: SavedReview } | { ok: false; problems: string[] };

/**
 * Checks a saved review before anyone relies on it. The shape, the fingerprints, each quote and
 * the draft are always checked. With the rules it used, every rule and level is too.
 */
export function checkSavedReview(file: unknown, rules: readonly Rule[] | null): CheckedReview {
  const read = SavedReviewSchema.safeParse(file);
  if (!read.success) {
    return {
      ok: false,
      problems: [`It isn't in the right format. ${z.prettifyError(read.error)}`],
    };
  }
  const review = read.data;
  const { design, answers, earlier } = review;
  const problems: string[] = [];
  const { sha256: said, ...rest } = review;
  if (fingerprint(rest) !== said) problems.push("The file was changed after it was saved.");
  if (sha256(design.text) !== design.sha256) {
    problems.push("The design's text doesn't match its fingerprint.");
  }
  if (Object.values(design.parts).some((part) => !design.text.includes(part.text))) {
    problems.push("A part of the design isn't in its text.");
  }
  for (const name of ARCHITECTS) {
    const text = textFor(name, design);
    for (const { evidence } of answers.architects[name].answer.findings) {
      if (evidence.kind === "quoted" && !quoteIsIn(text, evidence.quote)) {
        problems.push(`The ${name} quotes words that aren't in what it was given.`);
        break;
      }
    }
  }
  if (rules && rulesFingerprint(rules) !== review.rules.fingerprint) {
    problems.push("It used different rules from these.");
  } else if (rules) {
    const plan = answers.plan.answer.map((brief) => ({
      agent: brief.agent.split("@")[0],
      rules: brief.rules,
      focus: brief.focus,
    }));
    if (!planSchema(rules).safeParse({ architects: plan }).success) {
      problems.push("The plan doesn't cover each architect, or names a rule that isn't there.");
    }
    for (const name of ARCHITECTS) {
      const brief = plan.find((each) => each.agent === name);
      const given = { rules: brief ? rulesFor(brief, rules) : [], text: textFor(name, design) };
      if (!handInSchema(given).safeParse(answers.architects[name].answer).success) {
        problems.push(
          `The ${name}'s answer has a rule, a verdict or a level that isn't right, or a quote that isn't there.`,
        );
      }
    }
  }
  const parts = partAnswers(answers.architects);
  const join = joinSchema({ raised: raisedIn(parts), earlier: earlier.findings }).safeParse(
    answers.join.answer,
  );
  if (!join.success) {
    problems.push("The draft doesn't cover every finding.");
  } else {
    const again = draftedFrom({
      answers: parts,
      join: join.data,
      earlier: earlier.findings,
      draftedBy: answers.join.agent,
      at: answers.join.at,
    });
    if (steady(again) !== steady({ findings: review.findings, draft: review.draft })) {
      problems.push("The findings or the draft don't match the architects' answers.");
    }
  }
  return problems.length ? { ok: false, problems } : { ok: true, review };
}
