/*
 * The one module that talks to the API. Each side (the customer console and the architect desk)
 * has its own prefix and its own session cookie. Every response is checked against a schema
 * here, at the boundary; the types come from the schemas.
 */
import {
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
} from "@simplewebauthn/browser";
import { z } from "zod";

export type Side = "app" | "desk";

export const OrgRoleSchema = z.enum(["customer_admin", "customer_member"]);
export type OrgRole = z.infer<typeof OrgRoleSchema>;

const OrgRefSchema = z.object({ id: z.string(), name: z.string() });

export const MeSchema = z.object({
  name: z.string(),
  email: z.string(),
  architect: z.boolean(),
  memberships: z.array(z.object({ org: OrgRefSchema, role: OrgRoleSchema })),
});
export type Me = z.infer<typeof MeSchema>;

// Features the API doesn't know yet are dropped, not fatal: the nav just doesn't show them.
export const OrgSchema = z.object({
  org: OrgRefSchema,
  role: OrgRoleSchema,
  features: z.array(z.string()),
});
export type Org = z.infer<typeof OrgSchema>;

export const TestAccountSchema = z.object({
  key: z.string(),
  label: z.string(),
  name: z.string(),
  org: z.string().nullable(),
});
export type TestAccount = z.infer<typeof TestAccountSchema>;

export const CustomersSchema = z.object({
  features: z.array(z.string()),
  customers: z.array(z.object({ id: z.string(), name: z.string(), features: z.array(z.string()) })),
});
export type Customers = z.infer<typeof CustomersSchema>;

export const ModuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["module", "feature"]),
  package: z.object({ id: z.string(), name: z.string() }).nullable(),
  siteModules: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type DeskModule = z.infer<typeof ModuleSchema>;

export const FlagChangeSchema = z.object({
  at: z.string(),
  by: z.string(),
  orgId: z.string(),
  feature: z.string(),
  on: z.boolean(),
  reason: z.string(),
});
export type FlagChange = z.infer<typeof FlagChangeSchema>;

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

/** The system map, as the review page shows it (packages/engine, system-map.ts). */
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

/** A finding with its review and system: the customer's Actions page and risk register. */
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

/** A condition from a signed review, on the customer's Actions page. */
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

/** A signed evidence pack, on the customer's Evidence page. */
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

/** One trace step, as the engine records it (packages/engine, trace.ts). */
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

const ErrorSchema = z.object({
  error: z.string(),
  installUrl: z.string().optional(),
  problems: z.array(z.string()).optional(),
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Where to install the GitHub App, when that's what's missing. */
    readonly installUrl?: string,
    /** What's wrong with a system map the architect sent. */
    readonly problems: string[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const isUnauthorised = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

interface Request {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: string;
  headers?: Record<string, string>;
}

async function call(path: string, init: Request = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      body: init.body,
      credentials: "same-origin",
      headers: { Accept: "application/json", ...init.headers },
    });
  } catch {
    throw new ApiError(0, "We couldn't reach the server.");
  }
  if (response.status === 204) return null;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = ErrorSchema.safeParse(body);
    throw new ApiError(
      response.status,
      parsed.success ? parsed.data.error : "Something went wrong.",
      parsed.success && parsed.data.installUrl?.startsWith("https://github.com/")
        ? parsed.data.installUrl
        : undefined,
      parsed.success ? (parsed.data.problems ?? []) : [],
    );
  }
  return body;
}

/** Where a review's saved events stream from, for an EventSource. Not a call: never guarded. */
export function reviewEventsUrl(side: Side, org: string | null, id: string, after: number): string {
  const base =
    org === null ? `/api/${side}/reviews` : `/api/${side}/orgs/${encodeURIComponent(org)}/reviews`;
  return `${base}/${encodeURIComponent(id)}/events?after=${String(after)}`;
}

/** Where a review's AI bill of materials downloads from. A link, not a call: never guarded. */
export function aibomUrl(side: Side, org: string | null, id: string): string {
  const base =
    org === null ? `/api/${side}/reviews` : `/api/${side}/orgs/${encodeURIComponent(org)}/reviews`;
  return `${base}/${encodeURIComponent(id)}/aibom`;
}

/** Where a signed review's evidence pack, or its raw trace, downloads from. A link, not a call. */
export function packUrl(side: Side, org: string | null, id: string, trace = false): string {
  const base =
    org === null ? `/api/${side}/reviews` : `/api/${side}/orgs/${encodeURIComponent(org)}/reviews`;
  return `${base}/${encodeURIComponent(id)}/pack${trace ? "/trace" : ""}`;
}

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

export const PasskeySchema = z.object({
  id: z.string(),
  label: z.string(),
  synced: z.boolean(),
  addedAt: z.string(),
  lastUsedAt: z.string().nullable(),
});
export type Passkey = z.infer<typeof PasskeySchema>;
const ChallengeSchema = z.object({ id: z.string(), options: z.looseObject({}) });

export function createApi(side: Side) {
  const prefix = `/api/${side}`;
  const post = (path: string, body?: unknown) =>
    call(`${prefix}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const systemsBase = (org: string | null) =>
    org === null ? `${prefix}/systems` : `${prefix}/orgs/${encodeURIComponent(org)}/systems`;
  const reviewsBase = (org: string | null) =>
    org === null ? `${prefix}/reviews` : `${prefix}/orgs/${encodeURIComponent(org)}/reviews`;
  const systemAt = (org: string | null, id: string) =>
    `${systemsBase(org)}/${encodeURIComponent(id)}`;
  const sendSystem = async (method: "POST" | "PUT" | "DELETE", path: string, body?: unknown) =>
    SystemSchema.parse(
      await call(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    );

  return {
    side,
    async me(): Promise<Me> {
      return MeSchema.parse(await call(`${prefix}/me`));
    },
    async org(id: string): Promise<Org> {
      return OrgSchema.parse(await call(`${prefix}/orgs/${encodeURIComponent(id)}`));
    },
    async modules(): Promise<DeskModule[]> {
      return z.array(ModuleSchema).parse(await call(`${prefix}/modules`));
    },
    async customers(): Promise<Customers> {
      return CustomersSchema.parse(await call(`${prefix}/customers`));
    },
    async setFeature(
      org: string,
      feature: string,
      on: boolean,
      reason: string,
    ): Promise<FlagChange> {
      const path = `${prefix}/customers/${encodeURIComponent(org)}/features/${encodeURIComponent(feature)}`;
      return FlagChangeSchema.parse(
        await call(path, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ on, reason }),
        }),
      );
    },
    async method(): Promise<Method> {
      return MethodSchema.parse(await call(`${prefix}/method`));
    },
    async changes(): Promise<FlagChange[]> {
      return z.array(FlagChangeSchema).parse(await call(`${prefix}/changes`));
    },
    async profiles(): Promise<TestProfile[]> {
      return z.array(ProfileSchema).parse(await call(`${prefix}/profiles`));
    },
    // AI systems and their sources. On the desk, every customer's (org null); in the console,
    // one organisation's.
    async listSystems(org: string | null): Promise<AiSystem[]> {
      return z.array(SystemSchema).parse(await call(systemsBase(org)));
    },
    addSystem: (org: string | null, input: { org?: string; name: string; description: string }) =>
      sendSystem("POST", systemsBase(org), input),
    connectRepo: (org: string | null, id: string, repo: string, ref: string) =>
      sendSystem("PUT", `${systemAt(org, id)}/repo`, { repo, ref }),
    removeRepo: (org: string | null, id: string) =>
      sendSystem("DELETE", `${systemAt(org, id)}/repo`),
    setEndpoint: (
      org: string | null,
      id: string,
      endpoint: { baseUrl: string; profile: string; token: string },
    ) => sendSystem("PUT", `${systemAt(org, id)}/endpoint`, endpoint),
    removeEndpoint: (org: string | null, id: string) =>
      sendSystem("DELETE", `${systemAt(org, id)}/endpoint`),
    approveEndpoint: (id: string) => sendSystem("POST", `${systemAt(null, id)}/endpoint/approve`),
    // Reviews. On the desk every customer's (org null); in the console one organisation's, read
    // only.
    async listReviews(org: string | null, system?: string): Promise<Review[]> {
      const query = system ? `?system=${encodeURIComponent(system)}` : "";
      return z.array(ReviewSchema).parse(await call(`${reviewsBase(org)}${query}`));
    },
    async review(org: string | null, id: string): Promise<ReviewBody> {
      return ReviewBodySchema.parse(await call(`${reviewsBase(org)}/${encodeURIComponent(id)}`));
    },
    /** The architect's call on one threat, with any edit and a reason. Desk only. */
    async decideThreat(
      id: string,
      threat: string,
      change: { status: Threat["status"]; threat?: unknown; reason?: string },
    ): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await call(
          `${prefix}/reviews/${encodeURIComponent(id)}/threats/${encodeURIComponent(threat)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change),
          },
        ),
      );
    },
    /** The architect's triage of one finding. Desk only. */
    async triageFinding(id: string, finding: string, triage: FindingTriage): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await call(
          `${prefix}/reviews/${encodeURIComponent(id)}/findings/${encodeURIComponent(finding)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(triage),
          },
        ),
      );
    },
    /** Asks the fixer for a fix and a guardrail for each confirmed finding. Desk only. */
    async draftFixes(id: string): Promise<ReviewBody> {
      return ReviewBodySchema.parse(await post(`/reviews/${encodeURIComponent(id)}/fix`));
    },
    /** Reruns the tests that broke, twice each; with all, the rest of the plan too. Desk only. */
    async retest(id: string, all = false): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await post(`/reviews/${encodeURIComponent(id)}/retest`, all ? { all: true } : {}),
      );
    },
    /** Signs the go-live decision. Needs a sign-in from the last 10 minutes. Desk only. */
    async sign(id: string, decision: SignDecision): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await post(`/reviews/${encodeURIComponent(id)}/sign`, decision),
      );
    },
    /** Asks the compliance mapper to map the review to the checked control table. Desk only. */
    async mapControls(id: string): Promise<ReviewBody> {
      return ReviewBodySchema.parse(await post(`/reviews/${encodeURIComponent(id)}/controls`));
    },
    /** The architect's call on one proposal: approve (applies it) or reject with a reason. */
    async decideProposal(
      id: string,
      proposal: string,
      change: { status: "approved" } | { status: "rejected"; reason: string },
    ): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await call(
          `${prefix}/reviews/${encodeURIComponent(id)}/proposals/${encodeURIComponent(proposal)}`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(change),
          },
        ),
      );
    },
    /** The organisation's confirmed findings, each with its fix and owner. Console only. */
    async actions(org: string): Promise<OrgFinding[]> {
      return z
        .array(OrgFindingSchema)
        .parse(await call(`${prefix}/orgs/${encodeURIComponent(org)}/actions`));
    },
    /** The risks the architect accepted, each with an owner and an expiry. Console only. */
    /** Conditions from the organisation's signed reviews, soonest due first. */
    async conditions(org: string): Promise<OrgCondition[]> {
      return z
        .array(OrgConditionSchema)
        .parse(await call(`${prefix}/orgs/${encodeURIComponent(org)}/conditions`));
    },
    /** The organisation's signed evidence packs, newest first. */
    async packs(org: string): Promise<OrgPack[]> {
      return z
        .array(OrgPackSchema)
        .parse(await call(`${prefix}/orgs/${encodeURIComponent(org)}/packs`));
    },
    async risks(org: string): Promise<OrgFinding[]> {
      return z
        .array(OrgFindingSchema)
        .parse(await call(`${prefix}/orgs/${encodeURIComponent(org)}/risks`));
    },
    /** Accepts the plan, and any threat still open, and runs the tests. Desk only. */
    async acceptPlan(id: string, acceptRest: boolean): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await post(`/reviews/${encodeURIComponent(id)}/plan`, { acceptRest }),
      );
    },
    /** The architect's correction to a review's system map, with the reason. Desk only. */
    async correctMap(id: string, map: unknown, reason: string): Promise<ReviewBody> {
      return ReviewBodySchema.parse(
        await call(`${prefix}/reviews/${encodeURIComponent(id)}/map`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ map, reason }),
        }),
      );
    },
    async startReview(system: string): Promise<Review> {
      return ReviewSchema.parse(await post("/reviews", { system }));
    },
    async stopReview(id: string): Promise<void> {
      await post(`/reviews/${encodeURIComponent(id)}/stop`);
    },
    async reviewAgain(id: string): Promise<Review> {
      return ReviewSchema.parse(await post(`/reviews/${encodeURIComponent(id)}/again`));
    },
    async testAccounts(): Promise<TestAccount[]> {
      return z.array(TestAccountSchema).parse(await call(`${prefix}/test-accounts`));
    },
    async testSignIn(account: string): Promise<Me> {
      return MeSchema.parse(await post("/test-sign-in", { account }));
    },
    async signOut(): Promise<void> {
      await post("/sign-out");
    },

    // Passkeys: the browser does the signing (@simplewebauthn/browser), the API checks it.
    async passkeySignIn(): Promise<Me> {
      const { id, options } = ChallengeSchema.parse(await post("/passkey/start", {}));
      const response = await startAuthentication({
        optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
      });
      await post("/passkey/finish", { id, response });
      return MeSchema.parse(await call(`${prefix}/me`));
    },
    async enrolment(token: string): Promise<{ name: string; email: string }> {
      return z
        .object({ name: z.string(), email: z.string() })
        .parse(await post("/enrol/check", { token }));
    },
    async addPasskey(token: string, label = ""): Promise<Me> {
      const { id, options } = ChallengeSchema.parse(await post("/enrol/start", { token }));
      const response = await startRegistration({
        optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
      });
      await post("/enrol/finish", { token, id, response, label });
      return MeSchema.parse(await call(`${prefix}/me`));
    },
    async passkeys(): Promise<Passkey[]> {
      return z.array(PasskeySchema).parse(await call(`${prefix}/passkeys`));
    },
    async passkeyLink(): Promise<string> {
      return z.object({ token: z.string() }).parse(await post("/passkeys/link", {})).token;
    },
    async removePasskey(id: string): Promise<Passkey[]> {
      return z
        .array(PasskeySchema)
        .parse(await call(`${prefix}/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }));
    },
  };
}

export type Api = ReturnType<typeof createApi>;
