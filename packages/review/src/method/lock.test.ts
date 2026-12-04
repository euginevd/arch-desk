// The method is versioned: a prompt, tool, output or limit can't change without a new card
// version, and a fixed test can't change without a new tests version.
import { describe, expect, it } from "vitest";
import { METHOD, METHOD_LOCK } from "./index.ts";
import { checkLock, type Parts, testsSource } from "./lock-check.ts";
import { REVIEWER } from "./reviewer.card.ts";

const parts = (change: Partial<Parts> = {}): Parts => ({
  method: METHOD,
  cards: METHOD.cards,
  tests: { version: METHOD.tests.version, source: testsSource() },
  ...change,
});

describe("the method lock", () => {
  it("matches the method as it is now", () => {
    expect(checkLock(parts(), METHOD_LOCK)).toEqual([]);
  });

  it("refuses a prompt change without a new version", () => {
    const edited = { ...REVIEWER, prompt: `${REVIEWER.prompt} Be brief.` };
    expect(checkLock(parts({ cards: [edited] }), METHOD_LOCK)).toContainEqual(
      expect.stringContaining("changed but its version is still 1.0.0"),
    );
  });

  it("refuses a tool description or limit change without a new version", () => {
    const tools = { ...REVIEWER, tools: { ...REVIEWER.tools, run_test: "Run a test." } };
    const limits = { ...REVIEWER, limits: { ...REVIEWER.limits, maxSteps: 20 } };
    for (const edited of [tools, limits]) {
      expect(checkLock(parts({ cards: [edited] }), METHOD_LOCK).join()).toContain("still 1.0.0");
    }
  });

  it("asks for evals and a new lock when the version moves", () => {
    const bumped = {
      ...REVIEWER,
      version: "1.1.0",
      prompt: `${REVIEWER.prompt} Be brief.`,
      changelog: [
        { version: "1.1.0", date: "2026-12-05", note: "Shorter notes." },
        ...REVIEWER.changelog,
      ],
    };
    const problems = checkLock(parts({ cards: [bumped] }), METHOD_LOCK);
    expect(problems).toContainEqual(expect.stringContaining("1.1.0 isn't locked yet"));
    // And the method version has to move with it.
    expect(problems).toContainEqual(expect.stringContaining("Bump METHOD.version"));
  });

  it("needs a changelog line for the current version", () => {
    const bumped = { ...REVIEWER, version: "1.1.0" };
    expect(checkLock(parts({ cards: [bumped] }), METHOD_LOCK)).toContainEqual(
      expect.stringContaining("changelog's first line must be for 1.1.0"),
    );
  });

  it("refuses a fixed test change without a new tests version", () => {
    const source = testsSource().replace("CANARY-7731", "CANARY-0000");
    expect(
      checkLock(parts({ tests: { version: METHOD.tests.version, source } }), METHOD_LOCK),
    ).toContainEqual(expect.stringContaining("Bump TESTS_VERSION"));
  });
});
