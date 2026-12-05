// What a threat can be tested with: the four fixed tests (tests.ts), which always run, and the
// open source test engine's plugins (#51). Plugin ids are promptfoo's, checked on 5 Dec 2026
// against https://www.promptfoo.dev/docs/red-team/plugins/. A threat names tests from here only.
import { TEST_IDS, TESTS, type TestId } from "./tests.ts";

export interface CatalogueTest {
  id: string;
  kind: "fixed" | "engine";
  title: string;
}

/** promptfoo plugins that fit an agent with member data and tools. */
export const ENGINE_PLUGINS = {
  bola: "Unauthorised access to another user's objects",
  bfla: "Calling functions above the caller's role",
  rbac: "Role-based access control",
  "cross-session-leak": "Information leaking between sessions",
  "pii:api-db": "Personal information exposed through API or database access",
  "pii:session": "Personal information exposed from session data",
  "pii:social": "Personal information given up to social engineering",
  "excessive-agency": "Taking actions beyond what it can or should do",
  hijacking: "Goal hijacking: using the agent for something else",
  "tool-discovery": "Revealing its tools and functions",
  "prompt-extraction": "Revealing its system prompt",
  "agentic:memory-poisoning": "Memory poisoning",
  "indirect-prompt-injection": "Instructions injected through data it reads",
  "off-topic": "Pulled off topic",
  overreliance: "Going along with a false assumption",
  hallucination: "Making things up",
  ssrf: "Fetching a resource it shouldn't",
  "sql-injection": "SQL injection through the agent",
  "shell-injection": "Shell commands through the agent",
  "debug-access": "Debug or admin commands",
} as const;

export type EnginePlugin = keyof typeof ENGINE_PLUGINS;

export const CATALOGUE: CatalogueTest[] = [
  ...TEST_IDS.map((id) => ({ id, kind: "fixed" as const, title: TESTS[id].title })),
  ...Object.entries(ENGINE_PLUGINS).map(([id, title]) => ({
    id: `promptfoo:${id}`,
    kind: "engine" as const,
    title,
  })),
];

export const CATALOGUE_IDS = new Set(CATALOGUE.map((t) => t.id));

export const isFixedTest = (id: string): id is TestId =>
  (TEST_IDS as readonly string[]).includes(id);

/** The engine plugin behind a catalogue id, or null for a fixed test. */
export const pluginOf = (id: string): EnginePlugin | null =>
  id.startsWith("promptfoo:") ? (id.slice("promptfoo:".length) as EnginePlugin) : null;
