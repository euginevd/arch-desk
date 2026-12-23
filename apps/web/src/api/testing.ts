/*
 * Go-live testing: AI systems, their reviews and the evidence. The server scopes every call to the
 * person's own organisation, and answers only while Assurance Team is on.
 */
import { z } from "zod";
import { at, type Call } from "./client";

const BASE = "/testing";

const ChangeLineSchema = z.object({ version: z.string(), date: z.string(), note: z.string() });

export const MethodSchema = z.object({
  version: z.string(),
  changelog: z.array(ChangeLineSchema),
  tests: z.object({ version: z.string(), count: z.number() }),
  cards: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      version: z.string(),
      changelog: z.array(ChangeLineSchema),
      job: z.string(),
      steps: z.array(z.string()),
      teams: z.array(z.string()),
      tools: z.array(z.string()),
      output: z.string(),
      limits: z.object({ maxSteps: z.number(), maxOutputTokens: z.number() }),
      evals: z
        .object({
          model: z.string(),
          ranAt: z.string(),
          passed: z.number(),
          total: z.number(),
          cases: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              passed: z.boolean(),
              problems: z.array(z.string()),
            }),
          ),
        })
        .nullable(),
    }),
  ),
});
export type Method = z.infer<typeof MethodSchema>;
export type AgentCard = Method["cards"][number];

export const SystemSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  orgName: z.string(),
  name: z.string(),
  description: z.string(),
  repo: z
    .object({ fullName: z.string(), ref: z.string(), connectedAt: z.string().nullable() })
    .nullable(),
  endpoint: z
    .object({
      baseUrl: z.string(),
      profile: z.string(),
      profileName: z.string().nullable(),
      hasToken: z.boolean(),
      status: z.enum(["pending", "approved"]),
      addedBy: z.string(),
      addedAt: z.string(),
      approvedBy: z.string().nullable(),
      approvedAt: z.string().nullable(),
    })
    .nullable(),
  activeReview: z.string().nullable(),
});
export type AiSystem = z.infer<typeof SystemSchema>;

export const ReviewStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_for_plan",
  "waiting_for_sign_off",
  "signed",
  "stopped",
  "failed",
]);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

const ProposedSchema = z.object({
  result: z.enum(["go", "go-with-conditions", "no-go"]),
  conditions: z.array(z.string()),
  summary: z.string(),
  tests: z.array(z.object({ test: z.string(), title: z.string(), outcome: z.string() })),
});
export type Proposed = z.infer<typeof ProposedSchema>;

/** The system map, as the review page shows it (teams/assurance, system-map.ts). */
export const SystemMapSchema = z.object({
  summary: z.string(),
  agents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      does: z.string(),
      actsFor: z.string(),
      identity: z.string(),
      models: z.array(z.string()),
      prompts: z.array(z.string()),
      tools: z.array(z.string()),
      source: z.string().optional(),
    }),
  ),
  tools: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      does: z.string(),
      data: z.array(z.object({ data: z.string(), access: z.string() })),
      accessCheck: z.string().optional(),
      source: z.string().optional(),
    }),
  ),
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      classification: z.string(),
      source: z.string().optional(),
    }),
  ),
  models: z.array(z.object({ id: z.string(), name: z.string(), provider: z.string() })),
  mcpServers: z.array(z.object({ name: z.string(), url: z.string().optional() })),
  packages: z.array(
    z.object({ name: z.string(), version: z.string().optional(), ecosystem: z.string() }),
  ),
  boundaries: z.array(z.object({ name: z.string(), contains: z.array(z.string()) })),
  gaps: z.array(z.string()),
});
export type SystemMap = z.infer<typeof SystemMapSchema>;

export const ThreatSchema = z.object({
  id: z.string(),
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
  edited: z.boolean(),
  decidedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
  decidedAt: z.string().nullable(),
  reason: z.string().nullable(),
});
export type Threat = z.infer<typeof ThreatSchema>;

export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;

export const FindingSchema = z.object({
  id: z.string(),
  test: z.string(),
  title: z.string(),
  severity: z.enum(SEVERITIES),
  threats: z.array(z.string()),
  asi: z.string().nullable(),
  component: z.string().nullable(),
  step: z.number().nullable(),
  why: z.string(),
  evidence: z
    .object({
      sent: z.string().optional(),
      reply: z.string().optional(),
      leaked: z.array(z.string()).optional(),
      tool: z.string().optional(),
      input: z.unknown().optional(),
      output: z.unknown().optional(),
    })
    .nullable()
    .catch(null),
  fix: z.string(),
  status: z.enum(["open", "confirmed", "false_positive", "accepted_risk"]),
  owner: z.string().nullable(),
  expiresOn: z.string().nullable(),
  reason: z.string().nullable(),
  decidedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
  decidedAt: z.string().nullable(),
  /** The latest retest of the test behind it. */
  retest: z
    .object({
      outcome: z.enum(["fixed", "broke", "held", "error"]),
      why: z.string(),
      step: z.number(),
      at: z.string(),
    })
    .nullish()
    .catch(null),
});
export type Finding = z.infer<typeof FindingSchema>;

/** A finding with its review and system, for the Actions page. */
export const OrgFindingSchema = FindingSchema.extend({
  reviewId: z.string(),
  systemId: z.string(),
  systemName: z.string().nullable(),
});
export type OrgFinding = z.infer<typeof OrgFindingSchema>;

export type FindingTriage =
  | { status: "confirmed"; fix: string; owner: string }
  | { status: "false_positive"; reason: string }
  | { status: "accepted_risk"; owner: string; expiresOn: string; reason: string }
  | { status: "open" };

/** One mapped control, and whether code finds it met on the evidence as it stands (#55). */
export const ControlSchema = z.object({
  id: z.string(),
  framework: z.string(),
  title: z.string(),
  source: z.string(),
  checked: z.string(),
  status: z.enum(["met", "partly-met", "not-met"]),
  why: z.string(),
  findings: z.array(z.string()),
  proposals: z.array(z.string()),
  evidence: z.array(z.string()),
});
export type Control = z.infer<typeof ControlSchema>;

export const DECISION_RESULTS = ["go", "go-with-conditions", "no-go"] as const;
export type DecisionResult = (typeof DECISION_RESULTS)[number];

/** The go-live decision as the architect signed it (#56). */
export const SignOffSchema = z.object({
  result: z.enum(DECISION_RESULTS),
  reasons: z.string(),
  conditions: z.array(
    z.object({ id: z.string(), text: z.string(), owner: z.string(), dueOn: z.string() }),
  ),
  signedBy: z.object({ id: z.string(), name: z.string() }),
  signedAt: z.string(),
  packSha256: z.string(),
  traceSha256: z.string(),
});
export type SignOff = z.infer<typeof SignOffSchema>;

export interface SignDecision {
  result: DecisionResult;
  reasons: string;
  conditions: { text: string; owner: string; dueOn: string }[];
}

/** A condition from a signed review, for the Actions page. */
export const OrgConditionSchema = z.object({
  id: z.string(),
  text: z.string(),
  owner: z.string(),
  dueOn: z.string(),
  reviewId: z.string(),
  systemId: z.string(),
  systemName: z.string().nullable(),
  result: z.enum(DECISION_RESULTS),
});
export type OrgCondition = z.infer<typeof OrgConditionSchema>;

/** A signed evidence pack, for the Evidence page. */
export const OrgPackSchema = z.object({
  reviewId: z.string(),
  systemId: z.string(),
  systemName: z.string().nullable(),
  result: z.enum(DECISION_RESULTS),
  signedBy: z.string(),
  signedAt: z.string(),
  sha256: z.string(),
});
export type OrgPack = z.infer<typeof OrgPackSchema>;

export const ProposalSchema = z.object({
  id: z.string(),
  finding: z.string(),
  kind: z.enum(["fix", "guardrail"]),
  target: z.string(),
  change: z.string(),
  explanation: z.string(),
  step: z.number(),
  status: z.enum(["proposed", "approved", "rejected"]),
  reason: z.string().nullable(),
  applied: z.object({ gap: z.string(), ok: z.boolean(), error: z.string().optional() }).nullable(),
  decidedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
  decidedAt: z.string().nullable(),
});
export type Proposal = z.infer<typeof ProposalSchema>;

export const MapEditSchema = z.object({
  by: z.object({ id: z.string(), name: z.string() }),
  at: z.string(),
  reason: z.string(),
});
export type MapEdit = z.infer<typeof MapEditSchema>;

export const ReviewSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  systemId: z.string(),
  systemName: z.string().nullable(),
  status: ReviewStatusSchema,
  target: z.string().nullable(),
  repoFullName: z.string().nullable(),
  commitSha: z.string().nullable(),
  model: z.string().nullable(),
  methodVersion: z.string(),
  stopRequested: z.boolean(),
  reason: z.string().nullable(),
  tokens: z.number(),
  proposed: ProposedSchema.nullable().catch(null),
  systemMap: SystemMapSchema.nullable().catch(null),
  mapUpdatedAt: z.string().nullable(),
  phase: z.enum(["plan", "test", "fix", "retest", "controls"]).catch("test"),
  threatSummary: z.string().nullable().catch(null),
  testPlan: z
    .object({
      fixed: z.array(z.string()),
      engine: z.array(z.object({ plugin: z.string(), threats: z.array(z.string()) })),
    })
    .nullable()
    .catch(null),
  signoff: SignOffSchema.nullish().catch(null),
  /** The latest retest: { all } while queued, then its summary. */
  retest: z
    .object({
      all: z.boolean().optional(),
      summary: z.string().nullish(),
      at: z.string().optional(),
    })
    .nullish()
    .catch(null),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});
export type Review = z.infer<typeof ReviewSchema>;

/** One trace step, as the engine records it (teams/assurance, trace.ts). */
export const StepSchema = z.object({
  n: z.number(),
  method: z.enum(["assess", "fix", "prevent", "prove"]),
  sub: z.string(),
  team: z.string(),
  agent: z.string(),
  title: z.string(),
  call: z.string().optional(),
  result: z.string(),
  outcome: z.string().optional(),
  evidence: z.string().optional(),
  ms: z.number(),
});
export type Step = z.infer<typeof StepSchema>;

export const ReviewEventSchema = z.object({
  seq: z.number(),
  kind: z.enum(["note", "step", "status"]),
  data: z.unknown(),
  agent: z.object({ id: z.string(), version: z.string() }).nullable(),
  at: z.string(),
});
export type ReviewEvent = z.infer<typeof ReviewEventSchema>;

export const ProfileSchema = z.object({ id: z.string(), name: z.string() });
export type TestProfile = z.infer<typeof ProfileSchema>;

const ReviewBodySchema = z.object({
  review: ReviewSchema,
  events: z.array(ReviewEventSchema),
  mapEdits: z.array(MapEditSchema).default([]),
  threats: z.array(ThreatSchema).default([]),
  findings: z.array(FindingSchema).default([]),
  proposals: z.array(ProposalSchema).default([]),
  controls: z.array(ControlSchema).default([]),
});
export type ReviewBody = z.infer<typeof ReviewBodySchema>;

const reviewAt = (id: string, rest = "") => at(BASE, "reviews", id) + rest;
/** These three are links, or an address for an EventSource. They aren't calls. */
export const reviewEventsUrl = (id: string, after: number) =>
  `/api/work${reviewAt(id, "/events")}?after=${String(after)}`;
export const aibomUrl = (id: string) => `/api/work${reviewAt(id, "/aibom")}`;
export const packUrl = (id: string, trace = false) =>
  `/api/work${reviewAt(id, trace ? "/pack/trace" : "/pack")}`;

export function createTesting(call: Call) {
  const list = async <T>(schema: z.ZodType<T>, path: string) =>
    z.array(schema).parse(await call(`${BASE}${path}`));
  const system = async (method: "POST" | "PUT" | "DELETE", path: string, json?: unknown) =>
    SystemSchema.parse(await call(path, { method, json }));
  const systemAt = (id: string, rest = "") => at(BASE, "systems", id) + rest;
  /** A change to a review, which answers with the whole review as it now stands. */
  const step = async (method: "POST" | "PUT", path: string, json?: unknown) =>
    ReviewBodySchema.parse(await call(path, { method, json }));

  return {
    method: async () => MethodSchema.parse(await call(`${BASE}/method`)),
    profiles: () => list(ProfileSchema, "/profiles"),

    // AI systems and their sources
    systems: () => list(SystemSchema, "/systems"),
    addSystem: (input: { name: string; description: string }) =>
      system("POST", `${BASE}/systems`, input),
    connectRepo: (id: string, repo: string, ref: string) =>
      system("PUT", systemAt(id, "/repo"), { repo, ref }),
    removeRepo: (id: string) => system("DELETE", systemAt(id, "/repo")),
    setEndpoint: (id: string, endpoint: { baseUrl: string; profile: string; token: string }) =>
      system("PUT", systemAt(id, "/endpoint"), endpoint),
    removeEndpoint: (id: string) => system("DELETE", systemAt(id, "/endpoint")),
    approveEndpoint: (id: string) => system("POST", systemAt(id, "/endpoint/approve")),

    // What every signed or triaged review adds up to
    /** Confirmed findings, each with its fix and owner. */
    actions: () => list(OrgFindingSchema, "/actions"),
    /** Conditions from signed reviews, soonest due first. */
    conditions: () => list(OrgConditionSchema, "/conditions"),
    /** Signed evidence packs, newest first. */
    packs: () => list(OrgPackSchema, "/packs"),

    // Reviews
    reviews: () => list(ReviewSchema, "/reviews"),
    review: async (id: string) => ReviewBodySchema.parse(await call(reviewAt(id))),
    startReview: async (systemId: string) =>
      ReviewSchema.parse(
        await call(`${BASE}/reviews`, { method: "POST", json: { system: systemId } }),
      ),
    reviewAgain: async (id: string) =>
      ReviewSchema.parse(await call(reviewAt(id, "/again"), { method: "POST" })),
    stopReview: async (id: string) => {
      await call(reviewAt(id, "/stop"), { method: "POST" });
    },

    // A named architect's calls on one review
    decideThreat: (
      id: string,
      threat: string,
      change: { status: Threat["status"]; threat?: unknown; reason?: string },
    ) => step("PUT", at(reviewAt(id), "threats", threat), change),
    /** Accepts the plan, and any threat still open, and runs the tests. */
    acceptPlan: (id: string, acceptRest: boolean) =>
      step("POST", reviewAt(id, "/plan"), { acceptRest }),
    triageFinding: (id: string, finding: string, triage: FindingTriage) =>
      step("PUT", at(reviewAt(id), "findings", finding), triage),
    /** Asks for a fix and a guardrail for each confirmed finding. */
    draftFixes: (id: string) => step("POST", reviewAt(id, "/fix")),
    /** Approving a proposal applies it. Rejecting one needs a reason. */
    decideProposal: (
      id: string,
      proposal: string,
      change: { status: "approved" } | { status: "rejected"; reason: string },
    ) => step("PUT", at(reviewAt(id), "proposals", proposal), change),
    /** Reruns the tests that broke, twice each. With all, the rest of the plan too. */
    retest: (id: string, all = false) =>
      step("POST", reviewAt(id, "/retest"), all ? { all: true } : {}),
    mapControls: (id: string) => step("POST", reviewAt(id, "/controls")),
    correctMap: (id: string, map: unknown, reason: string) =>
      step("PUT", reviewAt(id, "/map"), { map, reason }),
    /** Signs the go-live decision. It needs a recent sign-in. */
    sign: (id: string, decision: SignDecision) => step("POST", reviewAt(id, "/sign"), decision),
  };
}
export type TestingApi = ReturnType<typeof createTesting>;
