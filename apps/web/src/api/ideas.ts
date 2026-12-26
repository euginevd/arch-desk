/* The early architecture check: an idea, its page, and what an architect answered. */
import { z } from "zod";
import { at, type Call } from "./client";

const ResultSchema = z.enum(["go-ahead", "use-existing", "not-now"]);
export type IdeaResult = z.infer<typeof ResultSchema>;
const SummarySchema = z.object({
  id: z.string(),
  words: z.string(),
  /** open: still being written. reused: they'll use what's there. sent: an architect has it. */
  status: z.enum(["open", "reused", "sent", "signed"]),
  result: ResultSchema.nullable(),
  by: z.string(),
  at: z.string(),
  own: z.boolean(),
});
export type IdeaSummary = z.infer<typeof SummarySchema>;

const AnswersSchema = z.object({
  cost: z.string().optional(),
  data: z.string().optional(),
  reliedOnBy: z.string().optional(),
});
export type IdeaAnswers = z.infer<typeof AnswersSchema>;
const ReuseSchema = z.object({
  id: z.string(),
  kind: z.enum(["system", "design", "blueprint"]),
  name: z.string(),
  about: z.string().nullable(),
  owner: z.string().nullable(),
  lifecycle: z.string().nullable(),
  /** The file it's in, or the signed design's id. */
  source: z.string(),
  /** The words it shares with the idea. */
  because: z.array(z.string()),
});
export type IdeaReuse = z.infer<typeof ReuseSchema>;
const RuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  text: z.string(),
  /** For a must: what would fail it. */
  blocks: z.string().nullable(),
  source: z.string(),
  because: z.array(z.string()),
});
export type IdeaRule = z.infer<typeof RuleSchema>;
const PathSchema = z.object({
  review: z.enum(["light", "full"]),
  why: z.array(z.string()),
  steps: z.array(z.object({ who: z.string(), does: z.string() })),
});
export type IdeaPath = z.infer<typeof PathSchema>;

export const IdeaSchema = SummarySchema.extend({
  answers: AnswersSchema,
  page: z.object({
    reuse: z.array(ReuseSchema),
    rules: z.array(RuleSchema),
    /** Null until the questions are answered. */
    path: PathSchema.nullable(),
  }),
  rulesVersion: z.number(),
  decided: z
    .object({ by: z.string(), at: z.string(), reasons: z.string(), sha256: z.string() })
    .nullable(),
});
export type Idea = z.infer<typeof IdeaSchema>;
export interface SignIdea {
  result: IdeaResult;
  reasons: string;
  /** What to leave out of the page, by id. */
  takeOut: string[];
  review: IdeaPath["review"];
}

export function createIdeas(call: Call) {
  return {
    list: async () => z.array(SummarySchema).parse(await call("/ideas")),
    open: async (id: string) => IdeaSchema.parse(await call(at("/ideas", id))),
    /** Answers with its id. */
    start: async (words: string) =>
      z.object({ id: z.string() }).parse(await call("/ideas", { method: "POST", json: { words } }))
        .id,
    answer: async (id: string, json: IdeaAnswers) =>
      IdeaSchema.parse(await call(at("/ideas", id, "answers"), { method: "PUT", json })),
    finish: async (id: string, to: "reused" | "sent") =>
      IdeaSchema.parse(await call(at("/ideas", id, "finish"), { method: "POST", json: { to } })),
    sign: async (id: string, json: SignIdea) =>
      IdeaSchema.parse(await call(at("/ideas", id, "sign"), { method: "POST", json })),
  };
}
export type IdeasApi = ReturnType<typeof createIdeas>;
