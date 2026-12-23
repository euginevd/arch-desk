// The method version: what the app's code gives the agents (their tools' words and the shape of
// each output), the fixed tests, the checked control table and the open source test engine. Every
// review records the method version it ran on, and each step the version of its agent, so a result
// can be reproduced and two reviews compared. An agent's own version is in its folder.
import { TESTS_VERSION, TEST_IDS } from "../tests.ts";
import { type AgentCard, type CardCode, cardOf } from "./card.ts";
import evals from "./evals.json" with { type: "json" };
import lock from "./lock.json" with { type: "json" };
import { COMPLIANCE_MAPPER_CODE } from "./compliance-mapper.card.ts";
import { DESIGN_REVIEWER_CODE } from "./design-reviewer.card.ts";
import { FIXER_CODE } from "./fixer.card.ts";
import { MAPPER_CODE } from "./mapper.card.ts";
import { REVIEWER_CODE } from "./reviewer.card.ts";
import { THREAT_MODELLER_CODE } from "./threat-modeller.card.ts";

export { DESIGN_REVIEWER, NOT_TESTED_CONDITION } from "./design-reviewer.card.ts";
export { MAPPER, MAX_READS } from "./mapper.card.ts";
export { REVIEWER } from "./reviewer.card.ts";
export { THREAT_MODELLER } from "./threat-modeller.card.ts";
export { FIXER } from "./fixer.card.ts";
export { COMPLIANCE_MAPPER } from "./compliance-mapper.card.ts";
export type { AgentCard } from "./card.ts";

const CODE = {
  mapper: MAPPER_CODE,
  "threat-modeller": THREAT_MODELLER_CODE,
  reviewer: REVIEWER_CODE,
  fixer: FIXER_CODE,
  "compliance-mapper": COMPLIANCE_MAPPER_CODE,
  "design-reviewer": DESIGN_REVIEWER_CODE,
} satisfies Record<string, CardCode>;
export type AgentId = keyof typeof CODE;

/** The version an organisation picked for an agent. Any it didn't pick runs at its current one. */
export type AgentVersions = Partial<Record<AgentId, string>>;

export const cardAt = (id: AgentId, versions: AgentVersions = {}): AgentCard =>
  cardOf(CODE[id], versions[id]);

export const METHOD = {
  version: "0.7.0",
  changelog: [
    {
      version: "0.7.0",
      date: "2026-12-05",
      note: "Adds Retest (the tests that broke, rerun twice by code) and the compliance mapper, which maps the review to a checked control table.",
    },
    {
      version: "0.6.0",
      date: "2026-12-05",
      note: "Adds the fixer: a fix and a guardrail for each confirmed finding, applied only when the architect approves.",
    },
    {
      version: "0.5.0",
      date: "2026-12-05",
      note: "Adds the test engine: promptfoo 0.127.0 writes messages for each accepted threat's plugins, sent only to the approved endpoint and judged by code.",
    },
    {
      version: "0.4.0",
      date: "2026-12-05",
      note: "Adds the threat modeller: threats from the map, tagged from checked MAESTRO and OWASP agentic lists, and a test plan the architect accepts before Test.",
    },
    {
      version: "0.3.0",
      date: "2026-12-05",
      note: "Adds the mapper: Scope maps the system from its repository, and the map becomes the AI bill of materials.",
    },
    {
      version: "0.2.0",
      date: "2026-12-05",
      note: "Adds the design reviewer, for a system with a repository and no test endpoint.",
    },
    {
      version: "0.1.0",
      date: "2026-12-04",
      note: "The v0 review: the reviewer card and the four fixed tests.",
    },
  ],
  cards: (Object.keys(CODE) as AgentId[]).map((id) => cardAt(id)),
  code: Object.values<CardCode>(CODE),
  tests: { version: TESTS_VERSION },
};

/** One recorded eval run of a card at one version. */
export interface EvalRecord {
  fingerprint: string;
  model: string;
  ranAt: string;
  passed: number;
  total: number;
  cases: { id: string; title: string; passed: boolean; problems: string[] }[];
}

export type EvalFile = Record<string, EvalRecord>;
export type LockFile = typeof lock;

export const RECORDED_EVALS = evals as EvalFile;
export const METHOD_LOCK: LockFile = lock;

/** The method as the desk's Agents page shows it. */
export function methodView() {
  return {
    version: METHOD.version,
    changelog: METHOD.changelog,
    tests: { version: METHOD.tests.version, count: TEST_IDS.length },
    cards: METHOD.cards.map((card) => ({
      id: card.id,
      name: card.name,
      version: card.version,
      changelog: card.changelog,
      job: card.job,
      steps: card.steps,
      teams: card.teams,
      tools: Object.keys(card.tools),
      output: card.output.tool,
      limits: card.limits,
      evals: RECORDED_EVALS[`${card.id}@${card.version}`] ?? null,
    })),
  };
}
