/* Decisions: the register, one record's trail, exceptions, and loading a coding agent's review. */
import { z } from "zod";
import { at, type Call } from "./client";

const Named = z.object({ id: z.string(), name: z.string() });
export type Named = z.infer<typeof Named>;
const Level = z.enum(["high", "medium", "low"]);
export const Status = z.enum(["draft", "sent-back", "signed", "superseded"]);
export type RecordStatus = z.infer<typeof Status>;
export const Result = z.enum(["approve", "approve-with-conditions", "send-back"]);
export type DesignResult = z.infer<typeof Result>;

/** Set when a review was made in a coding agent. The server words it, so every page says the same. */
export const OriginSchema = z
  .object({ tool: z.string(), says: z.string(), rulesNote: z.string().nullable() })
  .nullable();

const DecidedSchema = z.object({ by: z.string(), at: z.string(), reasons: z.string() }).nullable();
const DecisionSchema = z.object({
  record: z.object({
    id: z.string(),
    status: Status,
    designId: z.string(),
    designName: z.string(),
    result: Result,
    versions: z.object({ design: z.number() }),
    signature: z.object({ by: Named, at: z.string() }).nullable(),
  }),
  /** The project team's name. */
  team: z.string(),
  sentBack: DecidedSchema,
  origin: OriginSchema,
});
export type DecisionRow = z.infer<typeof DecisionSchema>;

const FiltersSchema = z.object({
  counts: z.record(z.enum(["all", ...Status.options]), z.number()),
  systems: z.array(Named),
  teams: z.array(Named),
  projectTeams: z.array(Named),
  signers: z.array(Named),
  /** Each agent and version that worked on one. The id is what to filter by. */
  agents: z.array(Named),
});
export type RegisterFilters = z.infer<typeof FiltersSchema>;

const ExceptionSchema = z.object({
  id: z.string(),
  designId: z.string(),
  designName: z.string(),
  team: Named,
  decisionId: z.string(),
  findingId: z.string(),
  rule: z.string(),
  title: z.string(),
  level: Level,
  reason: z.string(),
  acceptedBy: Named,
  acceptedAt: z.string(),
  endsOn: z.string(),
  extends: z.string().nullable(),
  state: z.enum(["current", "ending", "ended", "closed"]),
  daysLeft: z.number(),
  fixAsked: z.object({ by: z.string(), at: z.string(), note: z.string().nullable() }).nullable(),
});
export type Exception = z.infer<typeof ExceptionSchema>;

/** A condition of a decision that still stands, and how it's going. */
export const ConditionSchema = z.object({
  decisionId: z.string(),
  /** Counted from 1, in the order the record has them. */
  n: z.number(),
  text: z.string(),
  owner: z.string(),
  dueOn: z.string(),
  design: Named,
  team: z.string(),
  signedBy: z.string(),
  state: z.enum(["late", "soon", "later", "done"]),
  daysLeft: z.number(),
  done: z.object({ by: z.string(), at: z.string(), proof: z.string() }).nullable(),
});
export type ConditionRow = z.infer<typeof ConditionSchema>;

const FindingSchema = z.object({
  id: z.string(),
  title: z.string(),
  level: Level,
  status: z.enum(["open", "fixed", "accepted"]),
});
const TrailSchema = z.object({
  id: z.string(),
  status: Status,
  origin: OriginSchema,
  design: z.object({
    id: z.string(),
    name: z.string(),
    version: z.number(),
    sha256: z.string(),
    projectTeam: z.string(),
    submittedBy: z.string().nullable(),
    submittedAt: z.string(),
  }),
  rules: z.object({
    source: z.string(),
    version: z.number().nullable(),
    commit: z.string().nullable(),
  }),
  agents: z.array(z.string()),
  models: z.array(z.string()),
  reviewedBy: z.string(),
  findings: z.array(FindingSchema.extend({ rule: z.string(), exceptionId: z.string().nullable() })),
  draft: z.object({ by: z.string(), at: z.string() }),
  edits: z.array(
    z.object({ revision: z.number(), by: z.string(), at: z.string(), parts: z.array(z.string()) }),
  ),
  signed: z
    .object({
      by: z.string(),
      at: z.string(),
      reasons: z.string(),
      result: Result,
      packSha256: z.string().nullable(),
    })
    .nullable(),
  sentBack: DecidedSchema,
  replaces: z.string().nullable(),
  replacedBy: z.string().nullable(),
  exceptions: z.array(ExceptionSchema),
  threatModel: z
    .object({
      id: z.string(),
      sha256: z.string(),
      threats: z.number(),
      /** Written after the decision, so it isn't part of it. */
      own: z.boolean(),
    })
    .nullable(),
  versions: z.array(z.object({ id: z.string(), version: z.number(), status: Status })),
});
export type Trail = z.infer<typeof TrailSchema>;

/** What a saved review holds, before anyone loads it. */
const CheckedSchema = z.object({
  name: z.string(),
  version: z.number(),
  files: z.array(z.string()),
  madeWith: z.object({ tool: z.string(), version: z.string() }),
  models: z.array(z.string()),
  agents: z.array(z.string()),
  finishedAt: z.string(),
  rules: z.object({ used: z.number(), inUse: z.number(), note: z.string().nullable() }),
  result: Result,
  findings: z.array(FindingSchema),
  /** The design it would be the next version of. */
  joins: Named.extend({ team: Named }).nullable(),
  /** The project teams this person can load it for. */
  teams: z.array(Named),
});
export type CheckedReview = z.infer<typeof CheckedSchema>;
const LoadedSchema = z.object({
  id: z.string(),
  version: z.number(),
  decision: z.string(),
  joined: z.boolean(),
});
export type LoadedReview = z.infer<typeof LoadedSchema>;

/** What the file doesn't say. The last three are only for a new design. */
export interface LoadAnswers {
  stage: string;
  separate?: boolean;
  name?: string;
  team?: string;
  aiSystem?: boolean;
}

export interface RegisterFilter {
  status?: string;
  system?: string;
  team?: string;
  projectTeam?: string;
  signedBy?: string;
  outcome?: string;
  /** An agent and its version, such as security-architect@1.1.0. */
  agent?: string;
  /** Words to search for. */
  q?: string;
}
const query = (filter: RegisterFilter) => {
  const set = Object.entries(filter).filter((each): each is [string, string] => Boolean(each[1]));
  return set.length ? `?${new URLSearchParams(set).toString()}` : "";
};

/** The signed decisions this filter matches, as a file. */
export const exportUrl = (filter: RegisterFilter) => `/api/work/decisions/export${query(filter)}`;
/** A signed decision's evidence pack, as a file. */
export const decisionThreatModelUrl = (id: string) =>
  `/api/work${at("/decisions", id, "threat-model")}`;
export const decisionPackUrl = (id: string) => `/api/work${at("/decisions", id, "pack")}`;

export function createDecisions(call: Call) {
  const withFile = (file: File, answers: Partial<LoadAnswers> = {}) => {
    const form = new FormData();
    form.set("file", file);
    for (const [name, value] of Object.entries(answers)) form.set(name, String(value));
    return form;
  };
  return {
    list: async (filter: RegisterFilter = {}) =>
      z.array(DecisionSchema).parse(await call(`/decisions${query(filter)}`)),
    filters: async () => FiltersSchema.parse(await call("/decisions/filters")),
    trail: async (id: string) => TrailSchema.parse(await call(at("/decisions", id, "trail"))),

    conditions: async () => z.array(ConditionSchema).parse(await call("/conditions")),
    /** Says a condition was met, and what showed it. */
    conditionDone: async (id: string, n: number, proof: string) => {
      await call(at("/decisions", id, "conditions", String(n), "done"), {
        method: "POST",
        json: { proof },
      });
    },
    exceptions: async () => z.array(ExceptionSchema).parse(await call("/exceptions")),
    askForFix: async (id: string, note: string) => {
      await call(at("/exceptions", id, "ask-fix"), {
        method: "POST",
        json: note ? { note } : {},
      });
    },
    extend: async (id: string, reason: string) =>
      z
        .object({ id: z.string(), endsOn: z.string() })
        .parse(await call(at("/exceptions", id, "extend"), { method: "POST", json: { reason } })),

    checkReview: async (file: File) =>
      CheckedSchema.parse(
        await call("/saved-reviews/check", { method: "POST", body: withFile(file) }),
      ),
    loadReview: async (file: File, answers: LoadAnswers) =>
      LoadedSchema.parse(
        await call("/saved-reviews", { method: "POST", body: withFile(file, answers) }),
      ),
  };
}
export type DecisionsApi = ReturnType<typeof createDecisions>;
