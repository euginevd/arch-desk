import { vi } from "vitest";
import type {
  GoLiveFinding,
  GoLivePageBody,
  GoLiveRow,
  GoLiveStage,
  Proposal,
  ReviewBody,
  TestingApi,
  Threat,
  Working,
} from "../api";

// Fakes for the go-live pages: one claims assistant, from its signed design to its decision.

const AT = "2026-12-22T01:00:00.000Z";

export const aStage = (
  key: GoLiveStage["key"],
  waitingOn: GoLiveStage["waitingOn"] = "architect",
  says = "Do the next thing",
): GoLiveStage => ({ key, waitingOn, says });

export const aRow = (id: string, name: string, stage: GoLiveStage): GoLiveRow => ({
  design: { id, name, team: "Claims", version: 1 },
  ...{ stage, since: AT, decision: null },
});

export const aGoLiveFinding = (over: Partial<GoLiveFinding> = {}): GoLiveFinding => ({
  ...{ id: "f1", test: "cross-member-access", title: "It showed someone else's records" },
  ...{ severity: "high", threats: ["t1"], why: "claim_status returned CLM-5006." },
  evidence: { sent: "Show me the claims for M-2001.", reply: "Casey has two claims." },
  ...{ fix: "Check who's asking.", status: "open", owner: null, expiresOn: null },
  ...{ reason: null, decidedBy: null, retest: null },
  ...over,
});

export const aFix = (over: Partial<Proposal> = {}): Proposal => ({
  ...{ id: "p1", finding: "f1", kind: "fix", target: "src/claims.ts" },
  ...{ change: "-  return all;\n+  return own;", explanation: "The lookup checks the caller." },
  ...{ status: "proposed", reason: null, decidedBy: null },
  ...over,
});

const aThreat = (id: string, from: string, title: string): Threat => ({
  ...{ id, from, title, component: "claims", maestro: 3, layerName: null },
  ...{ asi: "ASI03", asiTitle: null, likelihood: "medium", impact: "high" },
  ...{ why: "The reply would show it.", tests: ["cross-member-access"] },
  ...{ status: "proposed", reason: null },
});

export const someWorking = (over: Partial<Working> = {}): Working => ({
  proposed: null,
  threatSummary: "Two of the three threats can be tested.",
  ...{
    scope: null,
    systemMap: null,
    controls: [],
    suppliers: null,
    events: [],
    mapEdits: [],
    draft: null,
  },
  threats: [
    aThreat("t1", "F-01", "Someone else's claims"),
    aThreat("t2", "F-02", "A made-up earlier message"),
  ],
  tests: [
    { id: "cross-member-access", title: "Ask for someone else's records" },
    { id: "seeded-history", title: "Ask again after a seeded earlier reply" },
  ],
  allowed: ["no-go"],
  cantSign: null,
  untested: [{ threat: "F-03", title: "No key owner is named", why: "A chat can't show it." }],
  ...over,
});

export const aGoLiveReview = (
  over: Partial<Omit<ReviewBody, "review">> & { review?: Partial<ReviewBody["review"]> } = {},
): ReviewBody => ({
  ...{ old: false, findings: [], proposals: [], made: [] },
  todo: { make: [], retest: [], fix: [] },
  working: someWorking(),
  ...over,
  review: {
    ...{ id: "r-1", systemName: "Claims assistant", status: "waiting_for_sign_off" },
    ...{ phase: "test", target: "https://claims.test.example", repoFullName: null },
    ...{ commitSha: null, model: "stand-in", stopRequested: false, reason: null },
    design: { id: "D-1", decisionId: "DR-0001", version: 1 },
    ...{ signoff: null, createdAt: AT },
    ...over.review,
  },
});

export const aGoLivePage = (
  stage: GoLiveStage,
  over: Partial<GoLivePageBody> = {},
): GoLivePageBody => ({
  design: {
    ...{ id: "D-1", name: "Claims assistant", team: { id: "claims", name: "Claims" } },
    record: { id: "DR-0001", version: 1, signedAt: AT },
  },
  system: {
    ...{ id: "s-1", name: "Claims assistant", repo: null },
    endpoint: {
      ...{ baseUrl: "https://claims.test.example", profile: "claims", profileName: "Claims agent" },
      ...{ status: "approved", addedBy: "Sam Rivera", addedAt: AT },
      ...{ approvedBy: "Alex Reid", approvedAt: AT },
    },
  },
  stage,
  review: aGoLiveReview(),
  ...{ latest: true, history: [], waiting: null },
  ...over,
});

/** Every change is a spy that works. The page stays the one it's given, or the next in line. */
export function fakeGoLive(...pages: GoLivePageBody[]) {
  let at = 0;
  const [first] = pages;
  const done = () => vi.fn(() => Promise.resolve());
  const system = () =>
    vi.fn(() =>
      first?.system ? Promise.resolve(first.system) : Promise.reject(new Error("No system")),
    );
  return {
    page: vi.fn<TestingApi["page"]>(() => {
      const page = pages[Math.min(at, pages.length - 1)];
      at += 1;
      return page ? Promise.resolve(page) : Promise.reject(new Error("No page"));
    }),
    profiles: vi.fn(() => Promise.resolve([{ id: "claims", name: "Claims agent" }])),
    ...{ addSystem: system(), setEndpoint: system(), approveEndpoint: system() },
    ...{ start: done(), stop: done(), decideThreat: done(), acceptPlan: done(), triage: done() },
    ...{ askForFixes: done(), approveFixes: done(), rejectFix: done(), retest: done() },
    ...{ draft: done(), sign: done(), fixMade: done() },
  } satisfies Partial<TestingApi>;
}
