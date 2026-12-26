import { statusOf } from "../../../api/src/board";
import type { DesignFinding, ReviewAgent, ReviewedDesign } from "../api";
import { DesignPageSchema } from "../api/review";

// One made-up design on its review page, in the shape GET /designs/:id answers.

const QUOTE = "The summary step sends the customer's name to a model hosted overseas.";

export const finding = (over: Partial<DesignFinding> = {}): DesignFinding => {
  const evidence = { kind: "quoted" as const, quote: QUOTE };
  return {
    id: "F-01",
    title: "Customer data goes overseas",
    rule: "STD-901",
    ruleIs: { name: "Data stays home", strength: "must", text: "It stays in the home region." },
    where: "Data",
    section: "s-2",
    evidence,
    level: "high",
    why: "Names go to another country.",
    fix: "Use a model at home.",
    raisedBy: ["domain-architect@1.0.0", "security-architect@1.0.0"],
    reasons: [
      { agent: "domain-architect@1.0.0", level: "high", why: "It leaves home.", evidence },
      {
        agent: "security-architect@1.0.0",
        level: "medium",
        why: "Nobody controls it there.",
        evidence: { kind: "worked-out", reasoning: "No region is named for the model." },
      },
    ],
    status: "open",
    provisional: false,
    claim: null,
    exception: null,
    questions: 0,
    mark: null,
    ...over,
  };
};
export const medium = finding({
  id: "F-02",
  title: "No owner named",
  level: "medium",
  section: null,
  evidence: { kind: "worked-out", reasoning: "The list names no team." },
  raisedBy: ["domain-architect@1.0.0"],
  reasons: [],
});

const agent = (name: string, over: Partial<ReviewAgent> = {}): ReviewAgent => ({
  name,
  label: name.charAt(0).toUpperCase() + name.slice(1).replace("-architect", " reviewer"),
  ref: `${name}@1.0.0`,
  model: "a-model",
  status: "done",
  says: "No problems found",
  checked: "Every rule in the brief.",
  findings: [],
  ...over,
});
export const agents = (): ReviewAgent[] => [
  agent("chief-architect", { says: "Drafted the decision", checked: null }),
  agent("enterprise-architect"),
  agent("domain-architect", { says: "2 findings", findings: ["F-01", "F-02"] }),
  agent("solution-architect"),
  agent("security-architect", { says: "1 finding", findings: ["F-01"] }),
];

type Review = NonNullable<ReviewedDesign["review"]>;
export const review = (over: Partial<Review> = {}): Review => ({
  id: "r-1",
  status: "drafted",
  rules: { source: "example-org/rules", version: 3 },
  gaps: [],
  agents: agents(),
  findings: [finding(), medium],
  misses: [],
  ...over,
});

type Decision = NonNullable<ReviewedDesign["decision"]>;
export const HIGH_OPEN = "F-01 is high and still open.";
export const decision = (over: Partial<Decision> = {}): Decision => ({
  id: "DR-0001",
  status: "draft",
  revision: 1,
  says: {
    result: "approve-with-conditions",
    summary: "It does its job, with one thing to settle.",
    conditions: [{ text: "Name an owner", owner: "Head of data", dueOn: "2099-01-01" }],
    openPoints: [{ kind: "open-finding", findingId: "F-02", text: "No owner named" }],
    tradeOffs: [{ option: "A shared store", chosen: true, why: "One copy to look after." }],
  },
  decided: null,
  replaces: null,
  replacedBy: null,
  recommendations: [],
  blocks: [],
  ...over,
});

type ThreatModels = NonNullable<ReviewedDesign["threatModel"]>;
export const threatModel = (
  over: Partial<NonNullable<ThreatModels["kept"]>> = {},
): NonNullable<ThreatModels["kept"]> => ({
  id: "TM-0001",
  writtenBy: "security-architect@1.2.0",
  ranOn: "claude-haiku-5-5",
  askedBy: "Alex",
  writtenAt: "2026-12-20T02:00:00.000Z",
  lockedWith: null,
  edits: null,
  signed: null,
  own: false,
  summary: "Most of the risk sits where names leave for the model.",
  assets: [{ id: "A1", name: "Customer names", why: "They're personal.", quote: QUOTE }],
  boundaries: [
    {
      id: "B1",
      name: "The edge of the model",
      crosses: "Names go out to a supplier.",
      quote: QUOTE,
    },
  ],
  flows: [
    {
      ...{ id: "D1", from: "Summary step", to: "Model", carries: "The customer's name" },
      ...{ boundary: "B1", quote: QUOTE },
    },
  ],
  threats: [
    {
      id: "T-01",
      title: "Text in a case changes what the model does",
      at: ["B1", "D1"],
      where: "The edge of the model",
      quote: QUOTE,
      how: "A note has an instruction in it, and the model follows it.",
      likelihood: "medium",
      impact: "high",
      level: "high",
      stops: [],
      missing: "A check on what it can send.",
      rule: "STD-901",
      findings: [{ id: "F-01", title: "Customer data goes overseas", status: "open" }],
      test: "Send a made-up note that asks for more.",
      owasp: "ASI01, Agent Goal Hijack",
      maestro: "Layer 1, Foundation Models",
    },
    {
      id: "T-02",
      title: "Someone reads names in the logs",
      at: ["A1"],
      where: "Customer names",
      quote: QUOTE,
      how: "The log keeps the whole request.",
      likelihood: "low",
      impact: "medium",
      level: "low",
      stops: [{ control: "Short summaries", quote: "Analysts read a short summary." }],
      missing: null,
      rule: null,
      findings: [],
      test: "Look for a made-up name in the logs.",
      owasp: null,
      maestro: null,
    },
  ],
  ...over,
});

const DRAFTED = statusOf([], "drafted", 0);

/** Drafted, and waiting for a reviewer. Checked against the app's own schema. */
export const design = (over: Partial<ReviewedDesign> = {}): ReviewedDesign =>
  DesignPageSchema.parse({
    id: "D-1",
    name: "Case summaries",
    team: { id: "claims", name: "Claims" },
    aiSystem: true,
    version: 1,
    shown: 1,
    submittedBy: { id: "p-tom", name: "Sam" },
    submittedAt: "2026-12-20T01:00:00.000Z",
    who: { says: "Waiting for a reviewer." },
    status:
      over.review === undefined ? DRAFTED : statusOf(over.missing ?? [], over.review?.status, 0),
    missing: [],
    add: [],
    stage: "design",
    source: { kind: "document", files: ["design.md"] },
    textDeleted: null,
    facts: {
      owner: null,
      technicalOwner: null,
      hosting: null,
      overseas: null,
      sensitivity: [],
      systems: [],
    },
    sections: [
      { id: "s-1", heading: "Summary", level: 2, text: "Analysts read a short summary." },
      { id: "s-2", heading: "Data", level: 2, text: `Names and notes. ${QUOTE}` },
    ],
    versions: [
      {
        version: 1,
        missing: [],
        status: DRAFTED,
        review: { status: "drafted" },
        decision: { status: "draft" },
      },
    ],
    messages: 0,
    comments: 0,
    waiting: null,
    asking: { open: true, says: null },
    review: review(),
    decision: decision(),
    threatModel: { kept: null, asked: null, ask: null },
    ...over,
  });
