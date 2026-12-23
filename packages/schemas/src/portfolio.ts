import { z } from "zod";
import {
  AgentRefSchema,
  DateSchema,
  LevelSchema,
  Line,
  Paragraph,
  RecordStatusSchema,
  RuleIdSchema,
  RulesVersionSchema,
  SignatureSchema,
  TimeSchema,
} from "./common.ts";
import { SystemCodeSchema, SystemSchema } from "./system.ts";

// The portfolio plan (docs/planners.md 4): what happens to every system, in what order, and what's
// still missing. A named architect signs one for the whole organisation.

export const PLAN_RESULTS = ["keep", "improve", "replace", "retire"] as const;
export type PlanResult = (typeof PLAN_RESULTS)[number];
/** Everything but keep is a change, so it has a step on the roadmap. */
export const PLAN_CHANGES = ["improve", "replace", "retire"] as const;
export type PlanChange = (typeof PLAN_CHANGES)[number];

export const PLAN_FINDING_KINDS = ["double-up", "technical-debt", "end-of-life"] as const;
export type PlanFindingKind = (typeof PLAN_FINDING_KINDS)[number];
export const PLAN_FINDING_LABEL: Record<PlanFindingKind, string> = {
  "double-up": "Double-up",
  "technical-debt": "Technical debt",
  "end-of-life": "End of life",
};

const Codes = z.array(SystemCodeSchema);

/** What a planner hands over for each problem. Code works out the level. */
export const NewPlanFindingSchema = z.strictObject({
  kind: z.enum(PLAN_FINDING_KINDS),
  title: Line,
  systems: Codes.min(1).max(20),
  /** The rule it breaks, or null when no rule covers it. */
  rule: RuleIdSchema.nullable(),
  /** Words copied from the list. Code looks for them in that system's own entry. */
  evidence: z
    .array(z.strictObject({ system: SystemCodeSchema, quote: Paragraph }))
    .min(1)
    .max(20),
  why: Paragraph,
  fix: Paragraph,
});
export type NewPlanFinding = z.infer<typeof NewPlanFindingSchema>;

export const PlanFindingSchema = NewPlanFindingSchema.extend({
  id: z.string().regex(/^P-\d{2,3}$/),
  level: LevelSchema,
  raisedBy: AgentRefSchema,
});
export type PlanFinding = z.infer<typeof PlanFindingSchema>;

/** What has to be settled, listed first. A gap is something nobody has given. */
export const PlanOpenPointSchema = z.strictObject({
  kind: z.enum(["gap", "disagreement", "clash"]),
  text: Paragraph,
  systems: Codes,
});
export type PlanOpenPoint = z.infer<typeof PlanOpenPointSchema>;

export const PlanDecisionSchema = z.strictObject({
  system: SystemCodeSchema,
  result: z.enum(PLAN_RESULTS),
  /** The system in the list that takes over, or null when nothing in it does. */
  replacedBy: SystemCodeSchema.nullable(),
  why: Paragraph,
});
export type PlanDecision = z.infer<typeof PlanDecisionSchema>;

const StepIdSchema = z.string().regex(/^R-\d{2,3}$/);
export const RoadmapStepSchema = z.strictObject({
  id: StepIdSchema,
  title: Line,
  change: z.enum(PLAN_CHANGES),
  systems: Codes.min(1),
  /** The owners the list gives for those systems. Empty when it gives none. */
  owners: z.array(Line),
  /** An end-of-life date from the list, or null when none was given. */
  by: DateSchema.nullable(),
  waitsFor: z.array(StepIdSchema),
  why: Paragraph,
});
export type RoadmapStep = z.infer<typeof RoadmapStepSchema>;

/** Dollars a year, added up by code. `missing` names the systems with no figure. */
export const PlanTotalSchema = z.strictObject({
  known: z.number().nonnegative(),
  missing: Codes,
});
export type PlanTotal = z.infer<typeof PlanTotalSchema>;

export const PlanCostsSchema = z.strictObject({
  /** Each system still running, and its own figure from the list. */
  systems: z.array(
    z.strictObject({ system: SystemCodeSchema, yearly: z.number().nonnegative().nullable() }),
  ),
  now: PlanTotalSchema,
  /** Once the plan is done. A replacement that isn't in the list has no figure, so it's missing. */
  after: PlanTotalSchema,
  /** Ways to spend less that were compared, and what each stops paying for. */
  options: z.array(
    z.strictObject({ title: Line, stops: Codes.min(1), why: Paragraph, saves: PlanTotalSchema }),
  ),
});
export type PlanCosts = z.infer<typeof PlanCostsSchema>;

/** The plan's own parts, as the planners draft them. */
export const PlanDraftSchema = z.strictObject({
  summary: Paragraph,
  openPoints: z.array(PlanOpenPointSchema),
  results: z.array(PlanDecisionSchema),
  roadmap: z.array(RoadmapStepSchema),
  findings: z.array(PlanFindingSchema),
  costs: PlanCostsSchema,
  draftedBy: AgentRefSchema,
  draftedAt: TimeSchema,
});
export type PlanDraft = z.infer<typeof PlanDraftSchema>;

export const PortfolioPlanSchema = PlanDraftSchema.extend({
  id: z.string().min(1),
  status: RecordStatusSchema,
  /** The list exactly as the planners were given it, so the plan still makes sense years later. */
  systems: z.array(SystemSchema),
  versions: z.strictObject({
    /** The list and the rules come from the same commit. */
    rules: RulesVersionSchema,
    agents: z.array(AgentRefSchema).min(1),
    models: z.array(Line).min(1),
  }),
  signature: SignatureSchema.nullable(),
  replaces: z.string().nullable(),
  replacedBy: z.string().nullable(),
}).superRefine((plan, c) => {
  const signed = plan.status === "signed" || plan.status === "superseded";
  const say = (path: string, message: string) => {
    c.addIssue({ code: "custom", path: [path], message });
  };
  if (signed && !plan.signature) say("signature", "A signed plan needs its signature");
  if (!signed && plan.signature) say("signature", "Only a signed plan has a signature");
  if ((plan.status === "superseded") !== (plan.replacedBy !== null))
    say("replacedBy", "Only a superseded plan names the one that replaced it");
});
export type PortfolioPlan = z.infer<typeof PortfolioPlanSchema>;
