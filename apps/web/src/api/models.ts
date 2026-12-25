/* The AI model: which one is in use, testing another, and the monthly budget. */
import { z } from "zod";
import { ScoreSchema } from "./agents";
import { at, type Call } from "./client";

export const ModelTestSchema = z.object({
  id: z.string(),
  model: z.string(),
  status: z.enum(["queued", "running", "done", "failed", "stopped"]),
  /** Reviews finished, of all it runs. Both are 0 until the engine picks it up. */
  done: z.number(),
  total: z.number(),
  tokens: z.object({ input: z.number(), output: z.number() }),
  /** US dollars so far. Null when the model has no price. */
  costUsd: z.number().nullable(),
  askedBy: z.string(),
  askedAt: z.string(),
  finishedAt: z.string().nullable(),
  problem: z.string().nullable(),
});
export type ModelTest = z.infer<typeof ModelTestSchema>;

const PriceSchema = z.object({ input: z.number(), output: z.number() });

export const ModelSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** What this one keeps, when it differs from its provider's others. */
  keeps: z.string().nullable(),
  inUse: z.boolean(),
  /** The model in the agents' own files. */
  isDefault: z.boolean(),
  /** missed: every architect has a score, and at least one misses a pass mark. */
  state: z.enum(["tested", "missed", "not-tested"]),
  tested: z.boolean(),
  agents: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      version: z.string(),
      score: ScoreSchema.nullable(),
    }),
  ),
  /** US dollars for a million tokens. */
  price: PriceSchema.extend({
    long: PriceSchema.extend({ over: z.number() }).optional(),
    checkedOn: z.string(),
  }).nullable(),
  estimate: z.object({
    reviews: z.number(),
    tokens: z.object({ input: z.number(), output: z.number() }),
    usd: z.number().nullable(),
    overBudget: z.boolean(),
  }),
  lastTest: ModelTestSchema.nullable(),
});
export type Model = z.infer<typeof ModelSchema>;

export const ProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The day its facts were checked. */
  checkedOn: z.string(),
  facts: z.array(z.string()),
  agree: z.string(),
  sources: z.array(z.object({ title: z.string(), url: z.url({ protocol: /^https$/ }) })),
  /** Nothing is sent until someone confirms it. */
  needed: z.boolean(),
  confirmed: z.object({ by: z.string(), at: z.string() }).nullable(),
});
export type Provider = z.infer<typeof ProviderSchema>;

export const ModelsSchema = z.object({
  inUse: z.object({
    models: z.array(z.object({ id: z.string(), name: z.string() })),
    source: z.enum(["choice", "default"]),
    chosenBy: z.string().nullable(),
    chosenAt: z.string().nullable(),
    tested: z.boolean(),
    message: z.string().nullable(),
  }),
  models: z.array(ModelSchema),
  providers: z.array(ProviderSchema),
  /** The demo answers with simple rules in code, so no model is called. */
  practice: z.boolean(),
  /** The model that still writes in a draft then, or null. */
  writingHelp: z.string().nullable().default(null),
  /** Test runs use the owner's own Claude plan, so they cost no money here. */
  testsOnPlan: z.boolean().default(false),
  /** The one being tested now. */
  testing: ModelTestSchema.nullable(),
});
export type Models = z.infer<typeof ModelsSchema>;

export const BudgetSchema = z.object({
  /** US dollars a month, or null for no limit. */
  monthlyUsd: z.number().nullable(),
  spentUsd: z.number(),
  spentOn: z.record(z.string(), z.number()),
  /** Dearest first. Null is a call that wasn't one agent's. */
  spentBy: z.array(
    z.object({
      agent: z.string().nullable(),
      usd: z.number(),
      calls: z.number(),
      tokens: z.number(),
    }),
  ),
  /** Finished design reviews that spent this month, and what one cost. Null: there were none. */
  reviews: z.object({
    count: z.number(),
    averageUsd: z.number().nullable(),
    mostUsd: z.number().nullable(),
  }),
  unpricedTokens: z.number(),
  state: z.enum(["none", "ok", "near", "reached"]),
  message: z.string().nullable(),
  waiting: z.number(),
  from: z.string(),
  until: z.string(),
  setBy: z.string().nullable(),
  setAt: z.string().nullable(),
});
export type Budget = z.infer<typeof BudgetSchema>;

export function createModels(call: Call) {
  return {
    list: async () => ModelsSchema.parse(await call("/models")),
    /** null goes back to the model in each agent's own file. */
    choose: async (model: string | null) =>
      ModelsSchema.parse(await call("/models/choice", { method: "PUT", json: { model } })),
    confirmProvider: async ({ id, checkedOn }: Provider) =>
      ModelsSchema.parse(
        await call(at("/models/providers", id, "confirm"), {
          method: "POST",
          json: { checkedOn, agrees: true },
        }),
      ),
    /** Spends money. Call it only once the person has seen the estimate and said yes. */
    startTest: async (model: string) =>
      ModelTestSchema.parse(
        await call(at("/models", model, "test"), { method: "POST", json: { confirm: true } }),
      ),
    test: async (id: string) => ModelTestSchema.parse(await call(at("/models/tests", id))),
    stopTest: async (id: string) =>
      ModelTestSchema.parse(await call(at("/models/tests", id, "stop"), { method: "POST" })),
    budget: async () => BudgetSchema.parse(await call("/models/budget")),
    setBudget: async (monthlyUsd: number | null) =>
      BudgetSchema.parse(await call("/models/budget", { method: "PUT", json: { monthlyUsd } })),
  };
}
export type ModelsApi = ReturnType<typeof createModels>;
