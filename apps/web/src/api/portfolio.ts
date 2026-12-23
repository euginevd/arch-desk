/* Portfolio: every system the organisation runs, and the plans for what changes next. */
import { z } from "zod";
import { at, type Call } from "./client";

const PlanStatusSchema = z.enum([
  "queued",
  "running",
  "stopped",
  "draft",
  "sent-back",
  "signed",
  "superseded",
]);
export type PlanStatus = z.infer<typeof PlanStatusSchema>;

const SystemSchema = z.object({
  code: z.string(),
  name: z.string(),
  owner: z.string().nullable(),
  lifecycle: z.string().nullable(),
  runsOn: z.string().nullable(),
  /** Dollars a year. Null: nobody has given it, which isn't the same as nothing. */
  yearlyCost: z.number().nullable(),
  endOfLife: z.string().nullable(),
  about: z.string().nullable(),
  design: z.string().nullable(),
  /** False for a design signed here that isn't in the list yet. */
  listed: z.boolean(),
  gaps: z.array(z.enum(["owner", "yearlyCost", "endOfLife"])),
  /** Its support has ended, or ends within a year. */
  ending: z.boolean(),
});
export type PortfolioSystem = z.infer<typeof SystemSchema>;

const ResultSchema = z.enum(["keep", "improve", "replace", "retire"]);
export type PlanResult = z.infer<typeof ResultSchema>;

/** What the systems with a figure add up to, and the ones without. */
const TotalSchema = z.object({ known: z.number(), missing: z.array(z.string()) });
export type PlanTotal = z.infer<typeof TotalSchema>;

const FindingSchema = z.object({
  id: z.string(),
  kind: z.enum(["double-up", "technical-debt", "end-of-life"]),
  level: z.enum(["high", "medium", "low"]),
  title: z.string(),
  systems: z.array(z.string()),
  rule: z.string().nullable(),
  evidence: z.array(z.object({ system: z.string(), quote: z.string() })),
  why: z.string(),
  fix: z.string(),
  raisedBy: z.string(),
});
export type PlanFinding = z.infer<typeof FindingSchema>;

const StepSchema = z.object({
  id: z.string(),
  title: z.string(),
  change: ResultSchema.exclude(["keep"]),
  systems: z.array(z.string()),
  owners: z.array(z.string()),
  by: z.string().nullable(),
  waitsFor: z.array(z.string()),
  why: z.string(),
});
export type PlanStep = z.infer<typeof StepSchema>;

const OpenPointSchema = z.object({
  kind: z.enum(["gap", "disagreement", "clash"]),
  text: z.string(),
  systems: z.array(z.string()),
});
export type PlanOpenPoint = z.infer<typeof OpenPointSchema>;

const DraftSchema = z.object({
  summary: z.string(),
  /** Gaps first. */
  openPoints: z.array(OpenPointSchema),
  results: z.array(
    z.object({
      system: z.string(),
      result: ResultSchema,
      replacedBy: z.string().nullable(),
      why: z.string(),
    }),
  ),
  roadmap: z.array(StepSchema),
  findings: z.array(FindingSchema),
  costs: z.object({
    now: TotalSchema,
    after: TotalSchema,
    options: z.array(
      z.object({
        title: z.string(),
        stops: z.array(z.string()),
        why: z.string(),
        saves: TotalSchema,
      }),
    ),
  }),
});
export type PlanDraft = z.infer<typeof DraftSchema>;

const RulesSchema = z.object({ source: z.string(), version: z.number().nullable() });

export const PlanSchema = z.object({
  id: z.string(),
  status: PlanStatusSchema,
  /** Why it hasn't started, when that's the monthly budget. */
  waiting: z.string().nullable(),
  rules: RulesSchema,
  /** The list as the planners were given it. */
  systems: z.array(SystemSchema),
  planners: z.array(
    z.object({
      step: z.string(),
      name: z.string(),
      title: z.string(),
      does: z.string(),
      ref: z.string().nullable(),
      status: z.enum(["waiting", "running", "done", "failed"]),
      problem: z.string().nullable(),
    }),
  ),
  /** Why it stopped. */
  gaps: z.array(z.string()),
  draft: DraftSchema.nullable(),
  askedBy: z.string(),
  askedAt: z.string(),
  decided: z.object({ by: z.string(), at: z.string(), reasons: z.string() }).nullable(),
  replaces: z.string().nullable(),
  replacedBy: z.string().nullable(),
});
export type PortfolioPlan = z.infer<typeof PlanSchema>;

export const PortfolioSchema = z.object({
  rules: RulesSchema.nullable(),
  systems: z.array(SystemSchema),
  /** Files in the list that couldn't be read. */
  problems: z.array(z.string()),
  /** Newest first. */
  plans: z.array(
    z.object({
      id: z.string(),
      status: PlanStatusSchema,
      askedAt: z.string(),
      decidedBy: z.string().nullable(),
      decidedAt: z.string().nullable(),
    }),
  ),
  /** Why no plan can be made now, or null when one can. */
  notNow: z.string().nullable(),
});
export type Portfolio = z.infer<typeof PortfolioSchema>;

export function createPortfolio(call: Call) {
  return {
    get: async () => PortfolioSchema.parse(await call("/portfolio")),
    plan: async (id: string) => PlanSchema.parse(await call(at("/portfolio/plans", id))),
    /** Asks the planners for a new one, and answers with its id. */
    ask: async () =>
      z.object({ id: z.string() }).parse(await call("/portfolio/plans", { method: "POST" })).id,
    carryOn: async (id: string) => {
      await call(at("/portfolio/plans", id, "carry-on"), { method: "POST" });
    },
    decide: async (id: string, json: { result: "sign" | "send-back"; reasons: string }) =>
      PlanSchema.parse(await call(at("/portfolio/plans", id, "decide"), { method: "POST", json })),
  };
}
export type PortfolioApi = ReturnType<typeof createPortfolio>;
