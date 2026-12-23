// The method lock: what the app's code gives each agent, and the fixed tests, as last locked.
// A change to a tool's words, an output's shape or a test without a new version is refused here.
// An agent's own files have their own lock (agents.lock.json), so an agent can be upgraded with
// no change to the code.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { type AgentCard, cardContent, type CardCode, codeContent } from "./card.ts";
import type { EvalFile } from "./index.ts";

export interface Parts {
  method: { version: string };
  code: CardCode[];
  tests: { version: string; source: string };
}

export interface Locked {
  method: { version: string };
  code: Record<string, string>;
  tests: { version: string; fingerprint: string };
}

/** A short fingerprint of some content: it changes when the content does. */
export function fingerprint(content: unknown): string {
  return createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 16);
}

/** The fixed tests' source, as their fingerprint covers it. Line endings don't count. */
export const testsSource = (): string =>
  readFileSync(new URL("../tests.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** What the lock would hold for the parts as they are now. */
export function lockFor(parts: Parts): Locked {
  return {
    method: { version: parts.method.version },
    code: Object.fromEntries(parts.code.map((each) => [each.id, fingerprint(codeContent(each))])),
    tests: { version: parts.tests.version, fingerprint: fingerprint(parts.tests.source) },
  };
}

/** Changes that need a new version before they can be locked. */
export function unbumped(parts: Parts, locked: Locked): string[] {
  const now = lockFor(parts);
  const problems: string[] = [];
  const testsChanged = locked.tests.fingerprint !== now.tests.fingerprint;
  if (testsChanged && locked.tests.version === now.tests.version) {
    problems.push(
      `the fixed tests changed but their version is still ${now.tests.version}. Bump TESTS_VERSION.`,
    );
  }
  const code = [...new Set([...Object.keys(now.code), ...Object.keys(locked.code)])].filter(
    (id) => now.code[id] !== locked.code[id],
  );
  const changed = [
    ...code.map((id) => `the tools or output of ${id}`),
    ...(testsChanged || locked.tests.version !== now.tests.version ? ["the fixed tests"] : []),
  ];
  if (changed.length && locked.method.version === now.method.version) {
    problems.push(
      `${changed.join(" and ")} changed but the method version is still ${now.method.version}. Bump METHOD.version.`,
    );
  }
  return problems;
}

/** What is wrong between the parts and the lock. An empty list means they agree. */
export function checkLock(parts: Parts, locked: Locked): string[] {
  const problems = unbumped(parts, locked);
  if (!problems.length && JSON.stringify(lockFor(parts)) !== JSON.stringify(locked)) {
    problems.push(`method ${parts.method.version} isn't locked yet. Run npm run method:lock.`);
  }
  return problems;
}

/**
 * Upgraded agents whose evals haven't passed. A major or minor version needs a pass on exactly
 * what it runs (docs/architecture.md 3.1). A patch is wording only, so it stands on the pass of
 * the version it patches. An agent's first version has no score yet: the Agents page shows its
 * evals as not run.
 */
export function unscored(
  cards: AgentCard[],
  evals: EvalFile,
  at: (card: AgentCard, version: string) => AgentCard,
): string[] {
  const line = (version: string) => version.replace(/\.\d+$/, "");
  return cards.flatMap((card) => {
    const same = card.changelog.filter((entry) => line(entry.version) === line(card.version));
    if (same.at(-1) === card.changelog.at(-1)) return [];
    const passed = same.some(({ version }) => {
      const run = evals[`${card.id}@${version}`];
      return (
        run?.passed === run?.total &&
        run?.fingerprint === fingerprint(cardContent(at(card, version)))
      );
    });
    return passed
      ? []
      : [`${card.id} ${card.version}: its evals haven't passed. Run npm run eval -- ${card.id}.`];
  });
}
