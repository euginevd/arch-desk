import type { Asked, Draft, DraftRow, DraftSection, Template, ToResolve } from "../api";

export const aSection = (over: Partial<DraftSection> = {}): DraftSection => ({
  id: "summary",
  heading: "Summary",
  guide: "What it's for.",
  needed: true,
  state: "empty",
  text: null,
  from: null,
  by: null,
  was: null,
  changedBy: null,
  help: null,
  ...over,
});

export const aDraft = (over: Partial<Draft> = {}): Draft => ({
  id: "a",
  name: "AML alert triage",
  team: { id: "claims", name: "Claims", architect: "Alex Reid" },
  aiSystem: true,
  design: null,
  files: [],
  supporting: [],
  pictures: false,
  sections: [aSection()],
  resolve: [],
  people: [],
  sharing: { mine: true, by: { id: "p-tom", name: "Sam Rivera" }, with: [], others: [] },
  rewrite: null,
  reused: null,
  check: null,
  returned: null,
  canRewrite: false,
  doubt: false,
  found: [],
  turns: [],
  next: "What does it do?",
  also: [],
  asking: { open: true, says: null },
  writingHelp: false,
  ready: false,
  updatedAt: "2026-12-20T01:00:00.000Z",
  ...over,
});

export const aDraftRow = (over: Partial<DraftRow> = {}): DraftRow => ({
  id: "a",
  name: "AML alert triage",
  left: 0,
  toResolve: 0,
  of: null,
  by: null,
  at: "2026-12-20T01:00:00.000Z",
  ...over,
});

export const aFinding = (over: Partial<ToResolve> = {}): ToResolve => ({
  id: "F-01",
  level: "high",
  title: "Data goes overseas",
  where: "Data",
  why: "Names leave the region.",
  quote: "It sends names overseas.",
  fix: "Use a model in the region.",
  rule: {
    id: "STD-901",
    name: "Data stays home",
    text: "Customer data stays in the home region.",
    good: "It runs in the region.",
    owner: "Head of data",
  },
  example: null,
  is: "open",
  change: null,
  ask: null,
  note: null,
  passed: null,
  ...over,
});

export const anAsk: Asked = {
  id: "q1",
  title: "No owner",
  question: "Who owns the case store?",
  by: "Casey Morgan",
  design: "AML alert triage",
  at: "2026-12-20T01:00:00.000Z",
};

export const templates: Template[] = [
  {
    id: "solution-design",
    name: "Solution design",
    about: "The one a review needs.",
    version: "2.0",
    prompt: "Write it.",
  },
  {
    id: "decision-record",
    name: "Architecture decision record",
    about: "One choice.",
    version: "1.0",
    prompt: "Write it.",
  },
];
