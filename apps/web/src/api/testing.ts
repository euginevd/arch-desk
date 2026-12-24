/*
 * Go-live: each signed design's system, its reviews and the evidence. The server holds every call to
 * the person's own organisation and teams, and answers only while Assurance Team is on.
 */
import { z } from "zod";
import { at, type Call } from "./client";

const BASE = "/testing";

const PersonSchema = z.object({ id: z.string(), name: z.string() });
export const GO_LIVE_RESULTS = ["go", "go-with-conditions", "no-go"] as const;
export type GoLiveResult = (typeof GO_LIVE_RESULTS)[number];
const ResultSchema = z.enum(GO_LIVE_RESULTS);
const ConditionSchema = z.object({ text: z.string(), owner: z.string(), dueOn: z.string() });
export type GoLiveCondition = z.infer<typeof ConditionSchema>;

/** Where a system is on its way to going live, and who has it now. */
export const StageSchema = z.object({
  key: z.enum([
    "connect",
    "approve-endpoint",
    "start",
    "running",
    "plan",
    "triage",
    "ask-fixes",
    "approve-fixes",
    "make-fixes",
    "retest",
    "draft",
    "sign",
    "live",
    "no-go",
    "new-version",
  ]),
  waitingOn: z.enum(["architect", "team", "agents"]).nullable(),
  says: z.string(),
});
export type GoLiveStage = z.infer<typeof StageSchema>;

export const GoLiveRowSchema = z.object({
  design: z.object({ id: z.string(), name: z.string(), team: z.string(), version: z.number() }),
  stage: StageSchema,
  since: z.string(),
  decision: z.object({ id: z.string(), result: ResultSchema }).nullable(),
});
export type GoLiveRow = z.infer<typeof GoLiveRowSchema>;

const ReviewStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_for_plan",
  "waiting_for_sign_off",
  "signed",
  "stopped",
  "failed",
]);
export type GoLiveReviewStatus = z.infer<typeof ReviewStatusSchema>;

export const OldReviewSchema = z.object({
  id: z.string(),
  system: z.string(),
  status: ReviewStatusSchema,
  result: ResultSchema.nullable(),
  createdAt: z.string(),
});
export type OldReview = z.infer<typeof OldReviewSchema>;

export const SystemSchema = z.object({
  id: z.string(),
  name: z.string(),
  repo: z
    .object({ fullName: z.string(), ref: z.string(), connectedAt: z.string().nullable() })
    .nullable(),
  endpoint: z
    .object({
      baseUrl: z.string(),
      profile: z.string(),
      profileName: z.string().nullable(),
      status: z.enum(["pending", "approved"]),
      addedBy: z.string(),
      addedAt: z.string(),
      approvedBy: z.string().nullable(),
      approvedAt: z.string().nullable(),
    })
    .nullable(),
});
export type AiSystem = z.infer<typeof SystemSchema>;

/** What the lead analyst saw in the build: agents, their tools and the data behind them. */
// Loose, so a correction sends back every part of it.
const SystemMapSchema = z.looseObject({
  summary: z.string(),
  agents: z.array(
    z.looseObject({
      id: z.string(),
      name: z.string(),
      does: z.string(),
      tools: z.array(z.string()),
    }),
  ),
  tools: z.array(
    z.looseObject({
      id: z.string(),
      name: z.string(),
      does: z.string(),
      data: z.array(z.looseObject({ data: z.string(), access: z.string() })),
      accessCheck: z.string().optional(),
    }),
  ),
  data: z.array(z.looseObject({ id: z.string(), name: z.string(), classification: z.string() })),
  models: z.array(z.looseObject({ name: z.string(), provider: z.string() })),
  gaps: z.array(z.string()),
});
export type SystemMap = z.infer<typeof SystemMapSchema>;

const ThreatSchema = z.object({
  id: z.string(),
  /** The finding or threat in the signed design it tests for. */
  from: z.string().optional(),
  title: z.string(),
  component: z.string(),
  maestro: z.number(),
  layerName: z.string().nullable().catch(null),
  asi: z.string(),
  asiTitle: z.string().nullable().catch(null),
  likelihood: z.string(),
  impact: z.string(),
  why: z.string(),
  tests: z.array(z.string()),
  status: z.enum(["proposed", "accepted", "dropped"]),
  reason: z.string().nullable(),
});
export type Threat = z.infer<typeof ThreatSchema>;

const EvidenceSchema = z.object({
  sent: z.string().optional(),
  reply: z.string().optional(),
  leaked: z.array(z.string()).optional(),
  tool: z.string().optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
});

const FindingSchema = z.object({
  id: z.string(),
  test: z.string(),
  title: z.string(),
  /** "critical" and "info" are only on reviews from before the analysts. */
  severity: z.enum(["critical", "high", "medium", "low", "info"]),
  impact: z.string().optional(),
  threats: z.array(z.string()),
  why: z.string(),
  evidence: EvidenceSchema.nullable().catch(null),
  fix: z.string(),
  status: z.enum(["open", "confirmed", "false_positive", "accepted_risk"]),
  owner: z.string().nullable(),
  expiresOn: z.string().nullable(),
  reason: z.string().nullable(),
  decidedBy: PersonSchema.nullable(),
  /** The latest run of the same test after a fix. */
  retest: z
    .object({
      outcome: z.enum(["fixed", "broke", "held", "error"]),
      why: z.string(),
      at: z.string(),
    })
    .nullish()
    .catch(null),
});
export type GoLiveFinding = z.infer<typeof FindingSchema>;

export type FindingTriage =
  | { status: "confirmed"; fix: string; owner: string }
  | { status: "false_positive"; reason: string }
  | { status: "accepted_risk"; owner: string; expiresOn: string; reason: string };

const ProposalSchema = z.object({
  id: z.string(),
  finding: z.string(),
  kind: z.enum(["fix", "guardrail"]),
  target: z.string(),
  change: z.string(),
  explanation: z.string(),
  status: z.enum(["proposed", "approved", "rejected"]),
  reason: z.string().nullable(),
  decidedBy: PersonSchema.nullable(),
});
export type Proposal = z.infer<typeof ProposalSchema>;

const FixMadeSchema = z.object({
  finding: z.string(),
  note: z.string(),
  by: PersonSchema,
  at: z.string(),
});
export type FixMade = z.infer<typeof FixMadeSchema>;

/** One control a finding affects, and whether code finds it met on the evidence as it stands. */
const ControlSchema = z.object({
  id: z.string(),
  framework: z.string(),
  title: z.string(),
  source: z.string(),
  status: z.enum(["met", "partly-met", "not-met"]),
  why: z.string(),
  findings: z.array(z.string()),
  evidence: z.array(z.string()),
});
export type Control = z.infer<typeof ControlSchema>;

/** The suppliers the signed design names, and what a rule asks for that the design doesn't show. */
const SupplierCheckSchema = z.object({
  rules: z.number().nullable(),
  suppliers: z.array(
    z.object({
      name: z.string(),
      reliesOn: z.string(),
      owner: z.string().nullable(),
      gaps: z.array(z.object({ rule: z.string(), missing: z.string() })),
    }),
  ),
});
export type SupplierCheck = z.infer<typeof SupplierCheckSchema>;

/** The decision as the architect signed it. */
const SignOffSchema = z.object({
  result: ResultSchema,
  reasons: z.string(),
  conditions: z.array(ConditionSchema),
  designWrong: z.string().nullish(),
  signedBy: PersonSchema,
  signedAt: z.string(),
  packSha256: z.string(),
});
export type SignOff = z.infer<typeof SignOffSchema>;

export interface GoLiveSigning {
  result: GoLiveResult;
  reasons: string;
  conditions: GoLiveCondition[];
  /** Why the approved design itself was wrong. Only with a no-go. */
  designWrong: string | null;
}

const ReviewSchema = z.object({
  id: z.string(),
  systemName: z.string().nullable(),
  status: ReviewStatusSchema,
  phase: z.string(),
  target: z.string().nullable(),
  repoFullName: z.string().nullable(),
  commitSha: z.string().nullable(),
  model: z.string().nullable(),
  stopRequested: z.boolean(),
  /** Why it stopped, failed, or came back without finishing. */
  reason: z.string().nullable(),
  design: z.object({ id: z.string(), decisionId: z.string(), version: z.number() }).nullable(),
  signoff: SignOffSchema.nullish().catch(null),
  createdAt: z.string(),
});
export type GoLiveReview = z.infer<typeof ReviewSchema>;

const StepSchema = z.object({
  title: z.string(),
  result: z.string(),
  outcome: z.string().optional(),
  call: z.string().optional(),
});
const EventSchema = z.object({
  seq: z.number(),
  kind: z.enum(["note", "step", "status"]),
  data: z.unknown(),
  agent: z.object({ id: z.string(), version: z.string() }).nullable(),
  at: z.string(),
});
export type ReviewEvent = z.infer<typeof EventSchema>;
/** One step an analyst took, or null for another kind of event. */
export const stepIn = (event: ReviewEvent) =>
  event.kind === "step" ? (StepSchema.safeParse(event.data).data ?? null) : null;

const TestResultSchema = z.object({ title: z.string(), outcome: z.string() });
/** The architect's side of a review. A project team never gets it. */
const WorkingSchema = z.object({
  proposed: z
    .object({
      tests: z.array(TestResultSchema.extend({ test: z.string() })),
      engine: z
        .object({ results: z.array(TestResultSchema.extend({ plugin: z.string() })) })
        .optional(),
    })
    .nullable()
    .catch(null),
  threatSummary: z.string().nullable(),
  scope: z
    .object({
      differences: z.array(z.object({ title: z.string(), design: z.string(), built: z.string() })),
    })
    .nullable()
    .catch(null),
  systemMap: SystemMapSchema.nullable().catch(null),
  controls: z.array(ControlSchema),
  suppliers: SupplierCheckSchema.nullable(),
  threats: z.array(ThreatSchema),
  tests: z.array(z.object({ id: z.string(), title: z.string() })),
  events: z.array(EventSchema),
  mapEdits: z.array(z.object({ by: PersonSchema, at: z.string(), reason: z.string() })),
  draft: z
    .object({
      summary: z.string(),
      conditions: z.array(ConditionSchema),
      design: z.object({ wrong: z.boolean(), why: z.string() }).nullable().catch(null),
      by: z.string(),
      at: z.string(),
      fresh: z.boolean(),
    })
    .nullable(),
  allowed: z.array(ResultSchema),
  cantSign: z.string().nullable(),
  untested: z.array(z.object({ threat: z.string(), title: z.string(), why: z.string() })),
});
export type Working = z.infer<typeof WorkingSchema>;

export const ReviewBodySchema = z.object({
  review: ReviewSchema,
  old: z.boolean(),
  findings: z.array(FindingSchema),
  proposals: z.array(ProposalSchema),
  made: z.array(FixMadeSchema),
  /** Findings still to be made, tested again, or given a fix. */
  todo: z.object({
    make: z.array(z.string()),
    retest: z.array(z.string()),
    fix: z.array(z.string()),
  }),
  working: WorkingSchema.nullable(),
});
export type ReviewBody = z.infer<typeof ReviewBodySchema>;

export const GoLivePageSchema = z.object({
  design: z.object({
    id: z.string(),
    name: z.string(),
    team: z.object({ id: z.string(), name: z.string() }),
    record: z.object({ id: z.string(), version: z.number(), signedAt: z.string() }),
  }),
  system: SystemSchema.nullable(),
  stage: StageSchema,
  review: ReviewBodySchema.nullable(),
  latest: z.boolean(),
  history: z.array(
    z.object({
      id: z.string(),
      status: ReviewStatusSchema,
      designVersion: z.number().nullable(),
      startedAt: z.string(),
      decision: z
        .object({
          id: z.string(),
          result: ResultSchema,
          signedBy: z.string(),
          signedAt: z.string(),
          replacedBy: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
  /** Why it hasn't started, when it's the budget. */
  waiting: z.string().nullable(),
});
export type GoLivePageBody = z.infer<typeof GoLivePageSchema>;

const AnalystSchema = z.object({
  name: z.string(),
  version: z.string(),
  does: z.string(),
  retired: z.boolean(),
  persona: z.string(),
  tools: z.array(z.string()),
});
export type Analyst = z.infer<typeof AnalystSchema>;

const ProfileSchema = z.object({ id: z.string(), name: z.string() });
export type TestProfile = z.infer<typeof ProfileSchema>;

const reviewAt = (id: string, rest = "") => at(BASE, "reviews", id) + rest;
/** These two are links to download, not calls. */
export const aibomUrl = (id: string) => `/api/work${reviewAt(id, "/aibom")}`;
export const packUrl = (id: string) => `/api/work${reviewAt(id, "/pack")}`;

export function createTesting(call: Call) {
  const system = async (method: "POST" | "PUT" | "DELETE", path: string, json?: unknown) =>
    SystemSchema.parse(await call(path, { method, json }));
  const systemAt = (id: string, rest = "") => at(BASE, "systems", id) + rest;
  /** A change to a review. The page is read again after it. */
  const change = async (method: "POST" | "PUT", path: string, json: unknown = {}) => {
    await call(path, { method, json });
  };

  return {
    board: async () =>
      z
        .object({ rows: z.array(GoLiveRowSchema), old: z.array(OldReviewSchema) })
        .parse(await call(`${BASE}/board`)),
    page: async (design: string, review: string | null) =>
      GoLivePageSchema.parse(
        await call(
          at(BASE, "designs", design) + (review ? `?review=${encodeURIComponent(review)}` : ""),
        ),
      ),
    review: async (id: string) => ReviewBodySchema.parse(await call(reviewAt(id))),
    /** One agent a review names, at that version, as it was. */
    agent: async (ref: string) => AnalystSchema.parse(await call(at(BASE, "agents", ref))),
    profiles: async () => z.array(ProfileSchema).parse(await call(`${BASE}/profiles`)),

    // The system behind a design, and what a review reads
    addSystem: (design: string) => system("POST", `${BASE}/systems`, { design }),
    connectRepo: (id: string, repo: string, ref: string) =>
      system("PUT", systemAt(id, "/repo"), { repo, ref }),
    removeRepo: (id: string) => system("DELETE", systemAt(id, "/repo")),
    setEndpoint: (id: string, endpoint: { baseUrl: string; profile: string; token: string }) =>
      system("PUT", systemAt(id, "/endpoint"), endpoint),
    removeEndpoint: (id: string) => system("DELETE", systemAt(id, "/endpoint")),
    approveEndpoint: (id: string) => system("POST", systemAt(id, "/endpoint/approve")),

    // A named architect's calls on one review
    start: (systemId: string) => change("POST", `${BASE}/reviews`, { system: systemId }),
    stop: (id: string) => change("POST", reviewAt(id, "/stop")),
    decideThreat: (
      id: string,
      threat: string,
      decided: { status: Threat["status"]; threat?: unknown; reason?: string },
    ) => change("PUT", at(reviewAt(id), "threats", threat), decided),
    /** Accepts the plan, with every threat still open, and runs the tests. */
    acceptPlan: (id: string) => change("POST", reviewAt(id, "/plan"), { acceptRest: true }),
    triage: (id: string, finding: string, triage: FindingTriage) =>
      change("PUT", at(reviewAt(id), "findings", finding), triage),
    askForFixes: (id: string) => change("POST", reviewAt(id, "/fix")),
    /** Approves every fix still waiting. Nothing changes until the project team makes it. */
    approveFixes: (id: string) => change("POST", reviewAt(id, "/fixes/approve")),
    rejectFix: (id: string, proposal: string, reason: string) =>
      change("PUT", at(reviewAt(id), "proposals", proposal), { status: "rejected", reason }),
    /** Runs the tests that broke again, twice each. With all, the rest of the plan too. */
    retest: (id: string, all = false) =>
      change("POST", reviewAt(id, "/retest"), all ? { all: true } : {}),
    draft: (id: string) => change("POST", reviewAt(id, "/draft")),
    correctMap: (id: string, map: unknown, reason: string) =>
      change("PUT", reviewAt(id, "/map"), { map, reason }),
    /** Signs the go-live decision. It needs a recent sign-in. */
    sign: (id: string, decision: GoLiveSigning) => change("POST", reviewAt(id, "/sign"), decision),

    /** The project team says it made an approved fix, and what it changed. */
    fixMade: (id: string, finding: string, note: string) =>
      change("POST", `${at(reviewAt(id), "findings", finding)}/made`, { note }),
  };
}
export type TestingApi = ReturnType<typeof createTesting>;
