import { vi } from "vitest";
import type {
  CheckedReview,
  ConditionRow,
  DecisionRow,
  DesignProgress,
  DecisionsApi,
  Exception,
  RecordStatus,
  Trail,
} from "../api";

const PRIYA = { id: "p-priya", name: "Priya Natarajan" };
const ALEX = { id: "p-alex", name: "Alex Reid" };
const CLAIMS = { id: "claims", name: "Claims" };

export const aRow = (
  id: string,
  designName: string,
  status: RecordStatus,
  over: Partial<DecisionRow> = {},
): DecisionRow => ({
  record: {
    id,
    status,
    designId: `D-${id}`,
    designName,
    result: "approve",
    versions: { design: 1 },
    submittedAt: "2026-12-16T01:00:00Z",
    signature:
      status === "signed" || status === "superseded"
        ? { by: ALEX, at: "2026-12-18T01:00:00Z", reasons: "It meets every rule." }
        : null,
  },
  team: "Claims",
  sentBack:
    status === "sent-back"
      ? { by: "Alex Reid", at: "2026-12-11T01:00:00Z", reasons: "Fix F-01 first." }
      : null,
  origin: null,
  ...over,
});

export const anException = (over: Partial<Exception> = {}): Exception => ({
  id: "E-0001",
  designId: "D-0001",
  designName: "Policy search",
  team: CLAIMS,
  decisionId: "DR-0002",
  findingId: "F-01",
  rule: "STD-901",
  title: "Customer names leave the country",
  level: "high",
  reason: "The home region gets this model in January.",
  acceptedBy: PRIYA,
  acceptedAt: "2026-12-01T01:00:00Z",
  endsOn: "2027-01-04",
  extends: null,
  state: "ending",
  daysLeft: 12,
  fixAsked: null,
  riskOwner: null,
  closed: null,
  ...over,
});

export const aCondition = (over: Partial<ConditionRow> = {}): ConditionRow => ({
  decisionId: "DR-0002",
  n: 1,
  text: "Move the evidence store to its own account.",
  owner: "Sam Rivera",
  dueOn: "2027-01-10",
  design: { id: "D-0001", name: "Policy search" },
  team: "Claims",
  signedBy: "Alex Reid",
  state: "later",
  daysLeft: 18,
  done: null,
  accountable: null,
  evidence: [],
  ...over,
});

export const aTrail = (over: Partial<Trail> = {}): Trail => ({
  id: "DR-0002",
  status: "signed",
  origin: null,
  design: {
    id: "D-0001",
    name: "Policy search",
    version: 2,
    sha256: "e".repeat(64),
    projectTeam: "Claims",
    submittedBy: "Sam Rivera",
    submittedAt: "2026-12-17T01:00:00Z",
  },
  rules: { source: "example-org/rules", version: 3, commit: "b".repeat(40) },
  agents: ["chief-architect@1.1.0", "security-architect@1.1.0"],
  models: ["a-model"],
  reviewedBy: "Architecture Team",
  findings: [
    {
      id: "F-01",
      title: "Customer names leave the country",
      level: "high",
      status: "accepted",
      rule: "STD-901",
      exceptionId: "E-0001",
    },
  ],
  draft: { by: "chief-architect@1.1.0", at: "2026-12-17T02:00:00Z" },
  edits: [{ revision: 2, by: "Alex Reid", at: "2026-12-18T00:30:00Z", parts: ["summary"] }],
  signed: {
    by: "Alex Reid",
    at: "2026-12-18T01:00:00Z",
    reasons: "The design does its job.",
    result: "approve",
    packSha256: "c".repeat(64),
  },
  sentBack: null,
  replaces: "DR-0001",
  replacedBy: null,
  threatModel: null,
  exceptions: [anException()],
  versions: [
    { id: "DR-0001", version: 1, status: "superseded" },
    { id: "DR-0002", version: 2, status: "signed" },
  ],
  ...over,
});

export const aCheckedReview = (over: Partial<CheckedReview> = {}): CheckedReview => ({
  name: "Case summaries",
  version: 1,
  files: ["design.md"],
  madeWith: { tool: "A coding agent", version: "1.0.0" },
  models: ["a-model"],
  agents: ["chief-architect@1.1.0"],
  finishedAt: "2026-12-20T01:00:00Z",
  rules: { used: 3, inUse: 3, note: null },
  result: "approve-with-conditions",
  findings: [{ id: "F-01", title: "Names go overseas", level: "high", status: "open" }],
  joins: null,
  teams: [CLAIMS, { id: "payments", name: "Payments" }],
  ...over,
});

/** The decisions calls, each with an answer. A test puts its own in place of any of them. */
/** One in review since yesterday, with nothing wrong. */
export const aProgress = (over: Partial<DesignProgress> = {}): DesignProgress => ({
  ...{ id: "D-0009", name: "Claims portal", team: "Claims", version: 1 },
  status: { key: "decision", says: "Awaiting decision" },
  who: "Waiting for Alex Reid to decide.",
  ...{ since: "2026-12-23T01:00:00Z", days: 1, stuck: null },
  ...{ answerIn: 4, dueOn: "2026-12-30", sentBack: null },
  ...over,
});

export const fakeDecisions = (over: Partial<DecisionsApi> = {}) => ({
  list: vi.fn<DecisionsApi["list"]>(() =>
    Promise.resolve([
      aRow("DR-0004", "Travel claims", "draft"),
      aRow("DR-0003", "Fraud scoring", "sent-back"),
      aRow("DR-0002", "Policy search", "signed"),
      aRow("DR-0001", "Policy search", "superseded"),
    ]),
  ),
  signed: vi.fn<DecisionsApi["signed"]>(() =>
    Promise.resolve([
      aRow("DR-0002", "Policy search", "signed"),
      aRow("DR-0001", "Policy search", "superseded"),
    ]),
  ),
  progress: vi.fn<DecisionsApi["progress"]>(() => Promise.resolve([])),
  filters: vi.fn<DecisionsApi["filters"]>(() =>
    Promise.resolve({
      counts: { all: 4, draft: 1, "sent-back": 1, signed: 1, superseded: 1, rejected: 0 },
      systems: [{ id: "D-0001", name: "Policy search" }],
      teams: [{ id: "architecture", name: "Architecture Team" }],
      projectTeams: [CLAIMS],
      signers: [ALEX],
      agents: [{ id: "chief-architect@1.1.0", name: "chief-architect@1.1.0" }],
    }),
  ),
  exceptions: vi.fn<DecisionsApi["exceptions"]>(() => Promise.resolve([anException()])),
  conditions: vi.fn<DecisionsApi["conditions"]>(() => Promise.resolve([aCondition()])),
  conditionsOf: vi.fn<DecisionsApi["conditionsOf"]>(() => Promise.resolve([aCondition()])),
  owners: vi.fn<DecisionsApi["owners"]>(() =>
    Promise.resolve([
      { ...ALEX, teams: [] },
      { ...PRIYA, teams: [] },
      { id: "p-tom", name: "Sam Rivera", teams: ["Claims"] },
    ]),
  ),
  ownCondition: vi.fn<DecisionsApi["ownCondition"]>(() => Promise.resolve()),
  giveEvidence: vi.fn<DecisionsApi["giveEvidence"]>(() => Promise.resolve()),
  askForMore: vi.fn<DecisionsApi["askForMore"]>(() => Promise.resolve()),
  ownException: vi.fn<DecisionsApi["ownException"]>(() => Promise.resolve()),
  closeException: vi.fn<DecisionsApi["closeException"]>(() => Promise.resolve()),
  conditionDone: vi.fn<DecisionsApi["conditionDone"]>(() => Promise.resolve()),
  trail: vi.fn<DecisionsApi["trail"]>(() => Promise.resolve(aTrail())),
  askForFix: vi.fn<DecisionsApi["askForFix"]>(() => Promise.resolve()),
  extend: vi.fn<DecisionsApi["extend"]>(() =>
    Promise.resolve({ id: "E-0002", endsOn: "2027-02-03" }),
  ),
  checkReview: vi.fn<DecisionsApi["checkReview"]>(() => Promise.resolve(aCheckedReview())),
  loadReview: vi.fn<DecisionsApi["loadReview"]>(() =>
    Promise.resolve({ id: "D-0009", version: 1, decision: "DR-0009", joined: false }),
  ),
  ...over,
});
