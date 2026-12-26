/* Agents: each one by the phase its job comes up in, with their versions, models and accuracy scores. */
import { z } from "zod";
import type { Call } from "./client";

/** How many, of how many. The percent is null when there was nothing to measure. */
const MeasuredSchema = z.object({
  got: z.number(),
  of: z.number(),
  percent: z.number().nullable(),
});
export type Measured = z.infer<typeof MeasuredSchema>;

export const ScoreSchema = z.object({
  /** The version that was scored. A patch keeps the score of the version it patches. */
  version: z.string(),
  scoredOn: z.string(),
  designs: z.number(),
  runs: z.number(),
  onPlan: z.boolean().default(false),
  found: MeasuredSchema,
  falseAlarms: MeasuredSchema,
  realRules: MeasuredSchema,
  sameAgain: MeasuredSchema,
  followed: MeasuredSchema,
  passes: z.boolean(),
  /** Each pass mark it misses, in words. */
  misses: z.array(z.string()),
  /** The version before, and each measure that fell since. */
  last: z
    .object({ version: z.string(), scoredOn: z.string(), drops: z.array(z.string()) })
    .nullable(),
});
export type Score = z.infer<typeof ScoreSchema>;

const ReleaseSchema = z.object({ on: z.string(), why: z.string() });

export const AgentSchema = z.object({
  name: z.string(),
  title: z.string(),
  does: z.string(),
  /** Who uses what it hands over, and where. */
  helps: z.string(),
  version: z.string(),
  released: ReleaseSchema,
  /** Newest first. */
  earlier: z.array(ReleaseSchema.extend({ version: z.string() })),
  model: z.object({ id: z.string(), name: z.string() }),
  /** Null: not scored yet. */
  score: ScoreSchema.nullable(),
  /** What reviewers said about its findings in real reviews. Null: it raises none in a design. */
  marks: z.object({ right: z.number(), wrong: z.number() }).nullable(),
  /** What it's made of. Null for an agent that isn't kept in files. */
  made: z
    .object({
      /** Null for anyone but an administrator. */
      persona: z.string().nullable(),
      skills: z.array(z.object({ name: z.string(), description: z.string() })),
      tools: z.array(z.string()),
      reads: z.array(z.string()),
      /** What else it can be asked to do. Its score is for its main work only. */
      jobs: z.array(z.string()),
      limits: z.object({
        steps: z.number(),
        outputTokens: z.number(),
        totalTokens: z.number(),
        minutes: z.number(),
      }),
    })
    .nullable(),
  /** What its newest step in a review here really used. Null: it hasn't run one. */
  ran: z
    .object({
      at: z.string(),
      design: z.string(),
      designVersion: z.number(),
      version: z.string(),
      model: z.string(),
      standards: z.number().nullable(),
    })
    .nullable(),
});
export type AgentDetails = z.infer<typeof AgentSchema>;

/** The agents whose jobs come up in one phase. */
export const AgentGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  agents: z.array(AgentSchema),
});
export type AgentGroup = z.infer<typeof AgentGroupSchema>;

const PartSchema = z.object({ got: z.number(), of: z.number() });
export type Part = z.infer<typeof PartSchema>;

/** How the models compared on one set of designs, and the one that recommends for every agent. */
export const ComparisonSchema = z.object({
  testedOn: z.string(),
  designs: z.number(),
  clean: z.number(),
  problems: z.number(),
  rules: z.number(),
  /** What an agent has to reach on a model before cost decides, as shares of 1. */
  bar: z.object({ serious: z.number(), falseAlarms: z.number() }),
  limits: z.array(z.string()),
  models: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      usdPerReview: z.number(),
      /** The cheapest one that every agent clears the bar on. */
      recommended: z.boolean(),
      cleanApproved: PartSchema,
      agents: z.array(
        z.object({
          name: z.string(),
          title: z.string(),
          /** The chief reviewer. Its false alarms are problems listed twice in the draft. */
          lead: z.boolean(),
          serious: PartSchema,
          falseAlarms: PartSchema,
          followed: PartSchema,
          clears: z.boolean(),
        }),
      ),
    }),
  ),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

export function createAgents(call: Call) {
  const answer = z.object({ groups: z.array(AgentGroupSchema) });
  return {
    groups: async () => answer.parse(await call("/agents")).groups,
    comparison: async () => ComparisonSchema.parse(await call("/agents/comparison")),
  };
}
export type AgentsApi = ReturnType<typeof createAgents>;
