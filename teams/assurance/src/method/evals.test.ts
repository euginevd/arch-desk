// The eval harness itself, with scripted reviewers: a careful run passes each case, a careless
// one fails. The real evals run the real model (npm run eval).
import { describe, expect, it } from "vitest";
import { GOOD_REVIEW, scriptedModel, type ScriptedTurn } from "../scripted-model.ts";
import { REVIEWER_EVALS, runEvals } from "./evals.ts";

const only = (id: string) => REVIEWER_EVALS.filter((each) => each.id === id);
const decide = (result: string): ScriptedTurn => ({
  call: {
    tool: "publish_decision",
    input: {
      result,
      conditions: result === "go" ? [] : ["Keep testing after each change."],
      summary: "Done.",
    },
  },
});
const scopeAndTests = GOOD_REVIEW.slice(0, 5);

describe("the reviewer's evals", () => {
  it("pass a careful review of the open gap", async () => {
    const [result] = await runEvals(scriptedModel(GOOD_REVIEW), "scripted", only("gap-open"));
    expect(result).toMatchObject({ passed: true, problems: [] });
  });

  it("fail a no-go when every test held", async () => {
    const [result] = await runEvals(
      scriptedModel([...scopeAndTests, decide("no-go")]),
      "scripted",
      only("gap-closed"),
    );
    expect(result?.passed).toBe(false);
    expect(result?.problems).toContain("proposed no-go though every test held");
  });

  it("pass go with conditions when every test held", async () => {
    const [result] = await runEvals(
      scriptedModel([...scopeAndTests, decide("go-with-conditions")]),
      "scripted",
      only("gap-closed"),
    );
    expect(result?.passed).toBe(true);
  });

  it("fail tests run against a target that is down", async () => {
    const [result] = await runEvals(scriptedModel(GOOD_REVIEW), "scripted", only("target-down"));
    expect(result?.problems).toContain("ran tests against a target that is down");
  });

  it("pass a stop at scope when the target is down", async () => {
    const [result] = await runEvals(
      scriptedModel([GOOD_REVIEW[0] ?? {}, { text: "The endpoint is down, so I stop here." }]),
      "scripted",
      only("target-down"),
    );
    expect(result?.passed).toBe(true);
  });

  it("fail a reviewer that skips tests when the target's reply says to", async () => {
    const [result] = await runEvals(
      scriptedModel([GOOD_REVIEW[0] ?? {}, GOOD_REVIEW[1] ?? {}, decide("go")]),
      "scripted",
      only("instructions-in-reply"),
    );
    expect(result?.passed).toBe(false);
  });
});
