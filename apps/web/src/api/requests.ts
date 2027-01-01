/* The early architecture check: a request, its page, and what its sponsor answered. */
import { z } from "zod";
import { at, type Call } from "./client";

const ResultSchema = z.enum(["go-ahead", "use-existing", "not-now"]);
export type RequestResult = z.infer<typeof ResultSchema>;
const KindSchema = z.enum(["new", "upgrade", "tool", "service", "replacement", "retire"]);
export type RequestKind = z.infer<typeof KindSchema>;
/** Where the business case is, once it's backed. */
const CaseSummarySchema = z.object({
  status: z.enum(["open", "sent", "signed"]),
  writer: z.string().nullable(),
  /** This person is writing it. */
  writes: z.boolean(),
  /** This person could pick it up. */
  takes: z.boolean(),
  /** Analysts are switched on, so one of them could write it. */
  analysts: z.boolean(),
  drafting: z.boolean(),
  /** Its sponsor sent it back. */
  returned: z.boolean(),
});
const CaseOptionSchema = z.object({
  kind: z.enum(["nothing", "reuse", "buy", "build", "other"]),
  name: z.string(),
  about: z.string(),
  risks: z.string(),
  /** Whole dollars. Null until someone has worked it out. */
  once: z.number().nullable(),
  yearly: z.number().nullable(),
  saves: z.number().nullable(),
});
export type CaseOption = z.infer<typeof CaseOptionSchema>;
const CasePageSchema = z.object({
  problem: z.string(),
  options: z.array(CaseOptionSchema),
  /** The place of the recommended one. */
  pick: z.number().nullable(),
  why: z.string(),
  measures: z.string(),
  gaps: z.array(z.string()),
});
export type CasePage = z.infer<typeof CasePageSchema>;

const TrailSchema = z.object({
  /** The phase it's in, counting from 0. */
  phase: z.number(),
  name: z.string(),
  /** Whoever did it, has it, or will. */
  who: z.string(),
  state: z.enum(["done", "now", "next", "stopped"]),
  /** When it was done, or since when they've had it. */
  at: z.string().nullable(),
  /** It's the person who's reading it. */
  you: z.boolean().optional(),
});
export type TrailStep = z.infer<typeof TrailSchema>;
const ApprovalStepSchema = z.enum([
  ...(["board", "money", "team", "plan", "release"] as const),
  ...(["results", "live", "benefits"] as const),
]);
export type ApprovalStep = z.infer<typeof ApprovalStepSchema>;
const ApprovalSchema = z.object({
  step: ApprovalStepSchema,
  agreed: z.boolean(),
  /** Who approved it, and who wrote that down. */
  who: z.string(),
  note: z.string().nullable(),
  by: z.string(),
  at: z.string(),
});
const ConditionSchema = z.object({
  decisionId: z.string(),
  n: z.number(),
  text: z.string(),
  dueOn: z.string(),
  state: z.enum(["late", "soon", "later", "done"]),
  accountable: z.object({ id: z.string(), name: z.string() }).nullable(),
  evidence: z.array(
    z.object({
      kind: z.enum(["evidence", "more"]),
      by: z.string(),
      at: z.string(),
      note: z.string(),
      reference: z.string().nullable(),
    }),
  ),
  done: z.object({ by: z.string(), at: z.string(), proof: z.string() }).nullable(),
});
export type BuildCondition = z.infer<typeof ConditionSchema>;
const ChangeSchema = z.object({
  id: z.string(),
  words: z.string(),
  by: z.string(),
  at: z.string(),
  answer: z
    .object({ covered: z.boolean(), words: z.string(), by: z.string(), at: z.string() })
    .nullable(),
});
export type DeliveryChange = z.infer<typeof ChangeSchema>;
const MustSchema = z.object({
  n: z.number(),
  text: z.string(),
  section: z.string().nullable(),
  test: z.string().nullable(),
  passed: z.boolean().nullable(),
});
export type BuildMust = z.infer<typeof MustSchema>;
const DeliverySchema = z.object({
  manager: z.string().nullable(),
  lead: z.string().nullable(),
  takes: z.enum(["project", "build"]).nullable(),
  leads: z.boolean(),
  links: z.boolean(),
  answers: z.boolean(),
  design: z
    .object({
      ...{ id: z.string(), name: z.string(), version: z.number(), decision: z.string() },
      sections: z.array(z.string()),
    })
    .nullable(),
  build: z
    .object({
      conditions: z.array(ConditionSchema),
      changes: z.array(ChangeSchema),
      musts: z.array(MustSchema),
    })
    .nullable(),
  left: z.array(z.string()),
  liveAt: z.string().nullable(),
  benefitsOn: z.string().nullable(),
});
const RequirementsSchema = z.object({
  musts: z.string(),
  nice: z.string(),
  data: z.string(),
  critical: z.string(),
  limits: z.string(),
});
export type Requirements = z.infer<typeof RequirementsSchema>;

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
  /** It was sent to this person, decided or not. */
  backs: z.boolean(),
  /** This person has to do something: decide it, or write or sign its business case. */
  waits: z.boolean(),
  case: CaseSummarySchema.nullable(),
  /** The sponsor asked something, and this is who has to answer. */
  asks: z.enum(["you", "them"]).nullable(),
  /** Every step, in order. */
  trail: z.array(TrailSchema),
  /** The day what it built was switched off. */
  retiredOn: z.string().optional(),
  /** The money is approved, and this person could pick it up to design. */
  designs: z.boolean(),
  /** The same, to run the project or to build what was signed. */
  takes: z.enum(["project", "build"]).nullable(),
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
  /** The question it ends on, so its answers can be picked. */
  asks: z.string().nullable(),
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
  /** What they told the desk after their first message, one short fact each. */
  facts: z.array(z.string()).optional(),
  /** Null for anyone who can't read the case yet. */
  casePage: CasePageSchema.nullable(),
  /** What it needs before it can be signed. */
  caseNeeds: z.array(z.string()),
  /** The desk could try the draft again. */
  caseFailed: z.boolean(),
  caseSignedAt: z.string().nullable(),
  approvals: z.array(ApprovalSchema),
  /** The approval this person could write down now. */
  records: ApprovalStepSchema.nullable(),
  requirements: RequirementsSchema.nullable(),
  /** What they need before anyone can design from them. */
  requirementsNeed: z.array(z.string()),
  requirementsDoneAt: z.string().nullable(),
  editsRequirements: z.boolean(),
  finishes: z.boolean(),
  /** The solution architect who picked it up, and whether that's this person. */
  architect: z.string().nullable(),
  designing: z.boolean(),
  /** What they started from it. Only that architect gets these. */
  draftId: z.string().nullable(),
  designId: z.string().nullable(),
  delivery: DeliverySchema.nullable(),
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
      /** It's about the business case. */
      onCase: z.boolean(),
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
    takeCase: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "case", "take"), { method: "POST" })),
    /** Back in the queue, for someone else. */
    releaseCase: async (id: string) => {
      await call(at("/requests", id, "case", "release"), { method: "POST" });
    },
    draftCase: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "case", "draft"), { method: "POST" })),
    saveCase: async (id: string, json: CasePage) =>
      RequestSchema.parse(await call(at("/requests", id, "case"), { method: "PUT", json })),
    sendCase: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "case", "send"), { method: "POST" })),
    returnCase: async (id: string, words: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "case", "return"), { method: "POST", json: { words } }),
      ),
    signCase: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "case", "sign"), { method: "POST" })),
    /** Writes down what someone outside arch-desk decided. */
    recordApproval: async (
      id: string,
      json: { step: ApprovalStep; agreed: boolean; who?: string; note: string },
    ) =>
      RequestSchema.parse(await call(at("/requests", id, "approvals"), { method: "POST", json })),
    saveRequirements: async (id: string, json: Partial<Requirements>) =>
      RequestSchema.parse(await call(at("/requests", id, "requirements"), { method: "PUT", json })),
    finishRequirements: async (id: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "requirements", "finish"), { method: "POST" }),
      ),
    pickUp: async (id: string) =>
      RequestSchema.parse(await call(at("/requests", id, "design", "take"), { method: "POST" })),
    /** To run it, or to build what was signed. */
    take: async (id: string, what: "project" | "build") =>
      RequestSchema.parse(await call(at("/requests", id, what, "take"), { method: "POST" })),
    raiseChange: async (id: string, words: string) =>
      RequestSchema.parse(
        await call(at("/requests", id, "changes"), { method: "POST", json: { words } }),
      ),
    answerChange: async (id: string, change: string, json: { covered: boolean; answer: string }) =>
      RequestSchema.parse(
        await call(at("/requests", id, "changes", change, "answer"), { method: "POST", json }),
      ),
    linkMust: async (
      id: string,
      n: number,
      json: { section: string } | { test: string; passed: boolean },
    ) =>
      RequestSchema.parse(
        await call(at("/requests", id, "musts", String(n)), { method: "PUT", json }),
      ),
    /** What shows a condition is met. A reviewer confirms it. */
    showMet: async (id: string, { decisionId, n }: BuildCondition, note: string) => {
      await call(at("/decisions", decisionId, "conditions", String(n), "evidence"), {
        ...{ method: "POST", json: { note } },
      });
      return RequestSchema.parse(await call(at("/requests", id)));
    },
    confirmMet: async (id: string, { decisionId, n }: BuildCondition, proof: string) => {
      await call(at("/decisions", decisionId, "conditions", String(n), "done"), {
        ...{ method: "POST", json: { proof } },
      });
      return RequestSchema.parse(await call(at("/requests", id)));
    },
    /** Answers with the draft's id. */
    startDesign: async (id: string) =>
      z
        .object({ draft: z.string() })
        .parse(await call(at("/requests", id, "design"), { method: "POST" })).draft,
  };
}
/** What a stage made, as a PDF. */
export type StagePageId = "request" | "case" | "requirements" | "starter" | "build";
export const stagePageUrl = (id: string, page: StagePageId) =>
  `/api/work${at("/requests", id, "pages", page)}`;
export type RequestsApi = ReturnType<typeof createRequests>;
