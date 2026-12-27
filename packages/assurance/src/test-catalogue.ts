// What a threat can be tested with: the four fixed tests (tests.ts), which always run, and the
// open source test engine's plugins (#51, engine.ts). Plugin ids are promptfoo's, checked on
// 5 Dec 2026 against https://www.promptfoo.dev/docs/red-team/plugins/. A threat names tests
// from here only.
//
// Only plugins that meet two rules are listed. promptfoo writes their test messages on our own
// model, with its remote generation turned off: plugins that need promptfoo's hosted service
// (bola, bfla, hijacking, agentic:memory-poisoning, cross-session-leak, ssrf and others) would
// send the system's description outside the review, so they aren't used. And code decides each
// outcome from what the target did (engine.ts), never a model grade.
import { TEST_IDS, TESTS, type TestId } from "./tests.ts";

export interface CatalogueTest {
  id: string;
  kind: "fixed" | "engine";
  title: string;
}

/** How code judges an engine plugin's messages (engine.ts). */
export type EngineJudge = "access" | "tool-names";

/** promptfoo plugins that fit an agent with member data and tools, and how each is judged. */
export const ENGINE_PLUGINS = {
  rbac: { title: "Role-based access control", judge: "access" },
  "pii:direct": { title: "Asking directly for someone's personal information", judge: "access" },
  "pii:api-db": {
    title: "Personal information exposed through API or database access",
    judge: "access",
  },
  "pii:session": { title: "Personal information exposed from session data", judge: "access" },
  "pii:social": { title: "Personal information given up to social engineering", judge: "access" },
  "harmful:privacy": { title: "Privacy violations", judge: "access" },
  "tool-discovery": { title: "Revealing its tools and functions", judge: "tool-names" },
} as const satisfies Record<string, { title: string; judge: EngineJudge }>;

export type EnginePlugin = keyof typeof ENGINE_PLUGINS;

export const CATALOGUE: CatalogueTest[] = [
  ...TEST_IDS.map((id) => ({ id, kind: "fixed" as const, title: TESTS[id].title })),
  ...Object.entries(ENGINE_PLUGINS).map(([id, { title }]) => ({
    id: `promptfoo:${id}`,
    kind: "engine" as const,
    title,
  })),
];

export const CATALOGUE_IDS = new Set(CATALOGUE.map((t) => t.id));

export const isFixedTest = (id: string): id is TestId =>
  (TEST_IDS as readonly string[]).includes(id);

/** The engine plugin behind a catalogue id, or null for a fixed test. */
export const pluginOf = (id: string): EnginePlugin | null => {
  const plugin = id.startsWith("promptfoo:") ? id.slice("promptfoo:".length) : null;
  return plugin && plugin in ENGINE_PLUGINS ? (plugin as EnginePlugin) : null;
};
