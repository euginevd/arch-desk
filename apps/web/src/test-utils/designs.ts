import { statusOf } from "../../../api/src/board";
import type { DesignSummary, Home, Received } from "../api";

/** A design with its decision drafted. Change what a test is about. */
export const aDesign = (over: Partial<DesignSummary> = {}): DesignSummary => {
  const design: Omit<DesignSummary, "status"> & Partial<DesignSummary> = {
    id: "D-0001",
    name: "Claim photo reader",
    team: { id: "claims", name: "Claims", architect: null },
    aiSystem: true,
    version: 1,
    submittedBy: { id: "p-tom", name: "Sam Rivera" },
    submittedAt: "2026-12-20T01:00:00.000Z",
    missing: [],
    review: { id: "R-0001", status: "drafted" },
    decision: { id: "DR-0001", status: "draft" },
    openFindings: 2,
    toAnswer: 0,
    serious: { high: 0, medium: 2 },
    column: "architecture",
    who: { turn: "named-architect", agents: [], says: "Waiting for a named architect." },
    since: "2026-12-20T01:00:00.000Z",
    days: 0,
    answerIn: 4,
    dueOn: "2026-12-29",
    accepted: 0,
    reviewers: ["security-architect"],
    updatedAt: "2026-12-20T01:00:00.000Z",
    stuck: null,
    ...over,
  };
  const { missing, review, toAnswer } = design;
  return { status: statusOf(missing, review?.status, toAnswer), ...design };
};

export const running = aDesign({
  id: "D-0002",
  name: "Hospital cover quotes",
  review: { id: "R-0002", status: "running" },
  decision: null,
  openFindings: 0,
  serious: { high: 0, medium: 0 },
  answerIn: null,
  dueOn: null,
  who: {
    turn: "agents",
    agents: ["solution-architect", "security-architect"],
    says: "Two AI reviewers are reading it.",
  },
  days: 1,
});

export const noDiagram = aDesign({
  id: "D-0003",
  name: "Member website move",
  aiSystem: false,
  missing: ["diagram", "data"],
  review: null,
  decision: null,
  openFindings: 0,
  serious: { high: 0, medium: 0 },
  answerIn: null,
  dueOn: null,
  column: "intake",
  who: { turn: "project-team", agents: [], says: "Waiting for a new version." },
  days: 3,
  stuck: { kind: "intake", reason: "Intake sent it back. Add a diagram." },
});

export const signed = aDesign({
  id: "D-0004",
  name: "Policy wording search",
  review: { id: "R-0004", status: "signed" },
  openFindings: 0,
  serious: { high: 0, medium: 0 },
  answerIn: null,
  dueOn: null,
  column: "signed",
  who: { turn: "nobody", agents: [], says: "Signed." },
});

/** What the server answers for someone with no role at all. */
export const aHome = (over: Partial<Home> = {}): Home => ({
  projectTeam: null,
  namedArchitect: null,
  rulesOwner: null,
  riskAudit: null,
  administrator: null,
  justFinished: [],
  ...over,
});

export const received = (over: Partial<Received> = {}): Received => ({
  id: "D-0009",
  version: 1,
  missing: [],
  add: [],
  review: { id: "R-0009", status: "queued" },
  waiting: null,
  ...over,
});
