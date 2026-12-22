// The method lock: each card's and the fixed tests' version and fingerprint, as last locked.
// A change to what the model sees, or to a test, without a new version is refused here, and
// a new version is locked only once its evals pass (lock.ts).
import { readFileSync } from "node:fs";
import { type AgentCard, cardContent, fingerprint, SEMVER } from "@arch-desk/engine";

export interface Parts {
  method: { version: string };
  cards: AgentCard[];
  tests: { version: string; source: string };
}

export interface Locked {
  method: { version: string; parts: Record<string, string> };
  cards: Record<string, { version: string; fingerprint: string }>;
  tests: { version: string; fingerprint: string };
}

/** The fixed tests' source, as their fingerprint covers it. Line endings don't count. */
export const testsSource = (): string =>
  readFileSync(new URL("../tests.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** What the lock would hold for the parts as they are now. */
export function lockFor(parts: Parts): Locked {
  const cards = Object.fromEntries(
    parts.cards.map((card) => [
      card.id,
      { version: card.version, fingerprint: fingerprint(cardContent(card)) },
    ]),
  );
  return {
    method: {
      version: parts.method.version,
      parts: {
        ...Object.fromEntries(parts.cards.map((card) => [card.id, card.version])),
        tests: parts.tests.version,
      },
    },
    cards,
    tests: { version: parts.tests.version, fingerprint: fingerprint(parts.tests.source) },
  };
}

/** What is wrong between the parts and the lock. An empty list means they agree. */
export function checkLock(parts: Parts, locked: Locked): string[] {
  const now = lockFor(parts);
  const problems: string[] = [];
  const relock = "Run npm run eval, then npm run method:lock.";

  for (const card of parts.cards) {
    if (!SEMVER.test(card.version))
      problems.push(`${card.id}: version ${card.version} isn't semver`);
    if (card.changelog[0]?.version !== card.version) {
      problems.push(`${card.id}: the changelog's first line must be for ${card.version}`);
    }
    const was = locked.cards[card.id];
    const is = now.cards[card.id];
    if (!was || !is) {
      problems.push(`${card.id}: not in the lock. ${relock}`);
    } else if (was.version === is.version && was.fingerprint !== is.fingerprint) {
      problems.push(
        `${card.id}: its prompt, tools, output or limits changed but its version is still ${card.version}. Give it a new version and a changelog line.`,
      );
    } else if (was.version !== is.version) {
      problems.push(`${card.id}: ${card.version} isn't locked yet. ${relock}`);
    }
  }
  if (
    locked.tests.version === now.tests.version &&
    locked.tests.fingerprint !== now.tests.fingerprint
  ) {
    problems.push(
      `the fixed tests changed but their version is still ${now.tests.version}. Bump TESTS_VERSION.`,
    );
  } else if (locked.tests.version !== now.tests.version) {
    problems.push(
      `the fixed tests ${now.tests.version} aren't locked yet. Run npm run method:lock.`,
    );
  }
  const partsChanged = JSON.stringify(locked.method.parts) !== JSON.stringify(now.method.parts);
  if (partsChanged && locked.method.version === now.method.version) {
    problems.push(
      `a part of the method changed but the method version is still ${now.method.version}. Bump METHOD.version.`,
    );
  } else if (locked.method.version !== now.method.version) {
    problems.push(`method ${now.method.version} isn't locked yet. Run npm run method:lock.`);
  }
  return problems;
}
