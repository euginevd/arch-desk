/* The early architecture check: a request, its page, and what its sponsor answered. */
import { z } from "zod";
import { at, type Call } from "./client";

const ResultSchema = z.enum(["go-ahead", "use-existing", "not-now"]);
export type RequestResult = z.infer<typeof ResultSchema>;
const KindSchema = z.enum(["new", "upgrade", "tool", "service", "replacement", "retire"]);
export type RequestKind = z.infer<typeof KindSchema>;
const SummarySchema = z.object({
  id: z.string(),
  kind: KindSchema,
  words: z.string(),
  /** What it's called, once the desk has read it. */
  title: z.string().nullable(),
  /** open: still being written. reused: they'll use what's there. sent: the sponsor has it. */
  status: z.enum(["open", "reused", "joined", "withdrawn", "sent", "decided"]),
  result: ResultSchema.nullable(),
  by: z.string(),
  at: z.string(),
  own: z.boolean(),
  sponsor: z.string().nullable(),
  /** Null until the questions are answered. */
  size: z.enum(["small", "medium", "large"]).nullable(),
  /** It was sent to this person, and they haven't decided. */
  waits: z.boolean(),
  /** The sponsor asked something, and this is who has to answer. */
  asks: z.enum(["you", "them"]).nullable(),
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
  /** Why the desk picked it, or null when it only shares words. */
  why: z.string().nullable(),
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
  why: z.string().nullable(),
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

/** What the problem costs in a year. */
const CostsSchema = z.object({
  times: z.number(),
  per: z.enum(["day", "week", "month", "year"]),
  minutes: z.number(),
  hourly: z.number().nullable(),
  hoursAYear: z.number(),
  people: z.number(),
  dollarsAYear: z.number().nullable(),
});
export type RequestCosts = z.infer<typeof CostsSchema>;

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
    /** What shares words with it, and the desk left out. */
    also: z.array(z.object({ id: z.string(), name: z.string(), source: z.string() })),
    /** Null until the questions are answered. */
    path: PathSchema.nullable(),
  }),
  rulesVersion: z.number(),
  costs: CostsSchema.nullable(),
  /** It was sent to this person, decided or not. */
  backs: z.boolean(),
  /** What the desk suggests. Only its sponsor gets it. */
  advice: z
    .object({ suggests: ResultSchema, why: z.string(), ask: z.string().nullable() })
    .nullable(),
  advising: z.boolean(),
  /** What the sponsor and whoever asked said to each other. */
  notes: z.array(
    z.object({
      id: z.string(),
      by: z.string(),
      own: z.boolean(),
      words: z.string(),
      at: z.string(),
    }),
  ),
  /** Everyone who needs the same thing and joined it. */
  joined: z.array(z.string()),
  /** The request it went in with. */
  joinedTo: z.string().nullable(),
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
    /** They need the same thing as this other request. */
    join: async (id: string, request: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "join"), { method: "POST", json: { request } }),
      ),
    withdraw: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "withdraw"), { method: "POST" })),
    /** Between the sponsor and whoever asked. */
    note: async (id: string, words: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "notes"), { method: "POST", json: { words } }),
      ),
    decide: async (id: string, json: { result: RequestResult; reasons: string }) =>
      RequestSchema.parse(await call(at("/requests", id, "decide"), { method: "POST", json })),
  };
}
export type RequestsApi = ReturnType<typeof createRequests>;
