/* The early architecture check: a request, its page, and what its sponsor answered. */
import { z } from "zod";
import { at, type Call } from "./client";

const ResultSchema = z.enum(["go-ahead", "use-existing", "not-now"]);
export type RequestResult = z.infer<typeof ResultSchema>;
const KindSchema = z.enum(["new", "upgrade", "tool", "service", "replacement"]);
export type RequestKind = z.infer<typeof KindSchema>;
const SummarySchema = z.object({
  id: z.string(),
  kind: KindSchema,
  words: z.string(),
  /** What it's called, once the desk has read it. */
  title: z.string().nullable(),
  /** open: still being written. reused: they'll use what's there. sent: the sponsor has it. */
  status: z.enum(["open", "reused", "sent", "decided"]),
  result: ResultSchema.nullable(),
  by: z.string(),
  at: z.string(),
  own: z.boolean(),
  sponsor: z.string().nullable(),
  /** Null until the questions are answered. */
  size: z.enum(["small", "medium", "large"]).nullable(),
  /** It was sent to this person, and they haven't decided. */
  waits: z.boolean(),
});
export type WorkRequestSummary = z.infer<typeof SummarySchema>;

const AnswersSchema = z.object({
  cost: z.string().optional(),
  data: z.string().optional(),
  reliedOnBy: z.string().optional(),
  change: z.string().optional(),
  vendor: z.string().optional(),
});
export type RequestAnswers = z.infer<typeof AnswersSchema>;
const ReuseSchema = z.object({
  id: z.string(),
  kind: z.enum(["system", "design", "blueprint"]),
  name: z.string(),
  about: z.string().nullable(),
  owner: z.string().nullable(),
  lifecycle: z.string().nullable(),
  /** The file it's in, or the signed design's id. */
  source: z.string(),
  /** The words it shares with the request. */
  because: z.array(z.string()),
});
export type CheckReuse = z.infer<typeof ReuseSchema>;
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
export type CheckRule = z.infer<typeof RuleSchema>;
const PastSchema = z.object({
  id: z.string(),
  kind: KindSchema,
  by: z.string(),
  at: z.string(),
  outcome: z.enum(["waiting", "reused", "go-ahead", "use-existing", "not-now"]),
  /** The words this request shares with it. */
  because: z.array(z.string()),
});
export type PastRequest = z.infer<typeof PastSchema>;
const PathSchema = z.object({
  size: z.enum(["small", "medium", "large"]),
  sizeWhy: z.string(),
  review: z.enum(["light", "full"]),
  why: z.array(z.string()),
  steps: z.array(z.object({ who: z.string(), does: z.string() })),
});
export type CheckPath = z.infer<typeof PathSchema>;

const TurnSchema = z.object({
  id: z.string(),
  said: z.string(),
  reply: z.string().nullable(),
  status: z.enum(["waiting", "done", "failed"]),
  problem: z.string().nullable(),
});

export const RequestSchema = SummarySchema.extend({
  /** What they and the desk said. Only its author gets it. */
  talk: z.array(TurnSchema),
  /** The desk can talk it through now. Without it, they pick their answers. */
  talks: z.boolean(),
  /** Who they named to back it, before it's sent. */
  namedSponsor: z.string().nullable(),
  answers: AnswersSchema,
  page: z.object({
    duplicates: z.array(PastSchema),
    reuse: z.array(ReuseSchema),
    rules: z.array(RuleSchema),
    /** Null until the questions are answered. */
    path: PathSchema.nullable(),
  }),
  rulesVersion: z.number(),
  decided: z.object({ at: z.string(), reasons: z.string() }).nullable(),
});
export type WorkRequest = z.infer<typeof RequestSchema>;
export function createRequests(call: Call) {
  return {
    list: async () => z.array(SummarySchema).parse(await call("/requests")),
    open: async (id: string) => RequestSchema.parse(await call(at("/requests", id))),
    /** Answers with its id. */
    start: async (words: string) =>
      z
        .object({ id: z.string() })
        .parse(await call("/requests", { method: "POST", json: { words } })).id,
    /** Something more for the desk. */
    say: async (id: string, words: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "say"), { method: "POST", json: { words } }),
      ),
    answer: async (id: string, json: RequestAnswers) =>
      RequestSchema.parse(await call(at("/requests", id, "answers"), { method: "PUT", json })),
    /** Who can back it. */
    sponsors: async () =>
      z
        .array(z.object({ id: z.string(), name: z.string() }))
        .parse(await call("/requests/sponsors")),
    send: async (id: string, sponsor: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "send"), { method: "POST", json: { sponsor } }),
      ),
    reuse: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "reuse"), { method: "POST" })),
    decide: async (id: string, json: { result: RequestResult; reasons: string }) =>
      RequestSchema.parse(await call(at("/requests", id, "decide"), { method: "POST", json })),
  };
}
export type RequestsApi = ReturnType<typeof createRequests>;
