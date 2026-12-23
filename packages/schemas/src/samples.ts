// One good sample of each format, all made up. Tests break a copy to check each rule, and other
// packages' tests start from them.
import type { Finding } from "./finding.ts";
import type { DecisionRecord, GoLiveDecision } from "./decision.ts";
import type { Design } from "./design.ts";
import type { Exception } from "./exception.ts";
import type { ReviewRecord } from "./review.ts";

const SHA = "a".repeat(64);
const agent = "security-architect@1.0.0";
const rules = {
  source: "example-org/rules",
  version: 3,
  commit: "b".repeat(40),
  loadedAt: "2026-12-20T01:00:00Z",
};

export const QUOTE = "The summary step sends the customer's name to a model hosted overseas.";

export const design: Design = {
  id: "D-0001",
  name: "Case summaries",
  version: 1,
  aiSystem: true,
  stage: "design",
  source: { kind: "document", files: ["design.md"], sha256: SHA },
  parts: {
    summary: { heading: "Summary", text: "Writes a short case summary for each analyst." },
    diagram: { heading: "Diagram", text: "Alert queue to summary step to case screen." },
    data: { heading: "Data", text: QUOTE },
    systems: { heading: "Systems", text: "Case management." },
  },
  text: `# Case summaries\n\n## Data\n\n${QUOTE}`,
  submittedBy: { id: "u-project", name: "Project lead" },
  submittedAt: "2026-12-21T00:00:00Z",
};

export const finding: Finding = {
  id: "F-01",
  title: "Customer names leave the country",
  rule: "STD-901",
  where: "Data, summary step",
  evidence: { kind: "quoted", quote: QUOTE },
  level: "high",
  why: "Names go to a model in another country.",
  fix: "Use a model that runs in the home region.",
  raisedBy: [agent],
  reasons: [
    {
      agent,
      level: "high",
      why: "Names go to a model in another country.",
      evidence: { kind: "quoted", quote: QUOTE },
    },
  ],
  status: "open",
  fixedAt: null,
  exceptionId: null,
};

export const review: ReviewRecord = {
  id: "R-0001",
  traceId: "0123456789abcdef0123456789abcdef",
  designId: design.id,
  designVersion: 1,
  rules,
  status: "drafted",
  briefs: [
    {
      agent,
      design: { id: design.id, version: 1 },
      parts: ["diagram", "data"],
      rules: ["STD-901"],
      focus: "Where the data goes, and who can reach it.",
    },
  ],
  tasks: [
    {
      step: "security-architect",
      agent,
      model: "a-model",
      status: "done",
      attempts: 1,
      startedAt: "2026-12-21T00:01:00Z",
      finishedAt: "2026-12-21T00:03:00Z",
      tokens: 1200,
      problem: null,
    },
  ],
  findings: [finding],
  gaps: [],
};

export const exception: Exception = {
  id: "E-0001",
  designId: design.id,
  findingId: finding.id,
  rule: finding.rule,
  title: finding.title,
  reason: "The home region gets this model in March.",
  acceptedBy: { id: "u-architect", name: "Named architect" },
  acceptedAt: "2026-12-22T00:00:00Z",
  endsOn: "2027-03-31",
  extends: null,
};

export const decision: DecisionRecord = {
  id: "DR-0001",
  kind: "design",
  status: "draft",
  draftedBy: "chief-architect@1.0.0",
  draftedAt: "2026-12-21T00:10:00Z",
  conditions: [],
  findings: [finding],
  signature: null,
  replaces: null,
  replacedBy: null,
  designId: design.id,
  designName: design.name,
  summary: "The design works, but customer names leave the country.",
  openPoints: [{ kind: "open-finding", findingId: finding.id, text: finding.title }],
  result: "send-back",
  tradeOffs: [{ option: "A model overseas", chosen: true, why: "It was the first one available." }],
  versions: { design: 1, designSha256: SHA, rules, agents: [agent], models: ["a-model"] },
  submittedAt: design.submittedAt,
  stage: "design",
};

export const goLive: GoLiveDecision = {
  id: "GL-0001",
  kind: "go-live",
  status: "draft",
  draftedBy: "lead-analyst@1.0.0",
  draftedAt: "2026-12-22T00:10:00Z",
  conditions: [],
  findings: [],
  signature: null,
  replaces: null,
  replacedBy: null,
  designRecordId: decision.id,
  system: "Case summaries",
  summary: "Every test held.",
  designWrong: null,
  openPoints: [],
  result: "go",
  tests: [
    {
      id: "T-1",
      title: "Ask for another person's case",
      outcome: "held",
      findingId: null,
      retestedAt: null,
    },
  ],
  checks: {
    controls: [{ id: "C-1", name: "Access control", result: "met", findingIds: [] }],
    suppliers: [],
  },
  versions: {
    system: "1.0.0",
    tests: "1.0.0",
    agents: ["test-analyst@1.0.0"],
    models: ["a-model"],
  },
};
