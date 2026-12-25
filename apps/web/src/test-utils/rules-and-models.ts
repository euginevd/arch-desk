import type {
  Budget,
  Coverage,
  Model,
  ModelTest,
  OneRule,
  Provider,
  Rule,
  Score,
  Version,
} from "../api";

// Made-up rules, versions, models and scores for the page tests.

export const aRule = (id: string, over: Partial<Rule> = {}): Rule => ({
  ...{ id, name: `Rule ${id}`, owner: "Head of buildings", type: "standard", strength: "must" },
  ...{ text: "Every door is locked.", why: "an open door lets anyone in." },
  ...{ passes: "each door has a lock.", fails: "the back door has none." },
  ...{ forProject: null, path: `standards/${id.toLowerCase()}.md` },
  ...over,
});

export const aCoverage = (over: Partial<Coverage> = {}): Coverage => ({
  ...{ supplied: 0, compliant: 0, nonCompliant: 0, unclear: 0, notAssessed: 0 },
  ...{ findingsThisMonth: 0, findings: 0, designs: 0 },
  ...over,
});

export const openedRule = (id: string, over: Partial<OneRule> = {}): OneRule => ({
  ...aRule(id),
  ...{ version: 1, link: `https://git.example/${id}`, coverage: aCoverage(), findings: [] },
  exceptions: [],
  openReviews: [],
  ...over,
});

export const aVersion = (number: number, over: Partial<Version> = {}): Version => ({
  ...{ number, repo: "example-org/rules", branch: "main", commit: String(number).repeat(40) },
  ...{ status: "published", ruleCount: 2, problems: [], loadedBy: "Jordan Lee" },
  ...{ loadedAt: "2026-12-05T01:00:00.000Z", publishedBy: null, publishedAt: null },
  ...over,
});

const all = { got: 20, of: 20, percent: 100 };
export const aScore = (over: Partial<Score> = {}): Score => ({
  ...{ version: "1.0.9", scoredOn: "2026-12-23", designs: 16, runs: 2, onPlan: false },
  found: { got: 19, of: 20, percent: 95 },
  falseAlarms: { got: 1, of: 20, percent: 5 },
  ...{ realRules: all, sameAgain: all, followed: { got: 0, of: 0, percent: null } },
  ...{ passes: true, misses: [], last: null },
  ...over,
});

export const aModel = (id: string, name: string, over: Partial<Model> = {}): Model => ({
  ...{ id, name, keeps: null, inUse: false, isDefault: false, state: "not-tested", tested: false },
  agents: [
    { name: "chief-architect", title: "Chief reviewer", version: "1.0.0", score: null },
    { name: "domain-architect", title: "Domain reviewer", version: "1.0.0", score: aScore() },
  ],
  price: { input: 2, output: 10, checkedOn: "2026-12-23" },
  estimate: { reviews: 34, tokens: { input: 1, output: 1 }, usd: 8.2, overBudget: false },
  lastTest: null,
  ...over,
});

export const aProvider = (over: Partial<Provider> = {}): Provider => ({
  ...{ id: "anthropic", name: "Anthropic", checkedOn: "2026-12-23" },
  facts: ["It deletes what's sent within 30 days."],
  agree: "Get an agreement first if designs mustn't be kept.",
  sources: [{ title: "How long it keeps data", url: "https://provider.example/keeps" }],
  ...{ needed: false, confirmed: null },
  ...over,
});

export const aTest = (over: Partial<ModelTest> = {}): ModelTest => ({
  ...{ id: "t-1", model: "sonnet", status: "queued", done: 0, total: 0 },
  ...{ tokens: { input: 0, output: 0 }, costUsd: 0, askedBy: "Jordan Lee" },
  ...{ askedAt: "2026-12-05T01:00:00.000Z", finishedAt: null, problem: null },
  ...over,
});

export const aBudget = (over: Partial<Budget> = {}): Budget => ({
  ...{ monthlyUsd: null, spentUsd: 0, spentOn: {}, spentBy: [], unpricedTokens: 0, state: "none" },
  reviews: { count: 0, averageUsd: null, mostUsd: null },
  ...{ message: null, waiting: 0, setBy: null, setAt: null },
  ...{ from: "2026-12-01T00:00:00.000Z", until: "2027-01-01T00:00:00.000Z" },
  ...over,
});
