// Retest (#54): after the fix, rerun exactly what broke, twice, and say fixed or still broke.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeGap } from "./client.ts";
import { ENGINE, enginePurpose, writeMessages } from "./engine.ts";
import type { Finding } from "./findings.ts";
import type { ReviewEvent } from "./review.ts";
import { RETEST_RUNS, runRetest } from "./retest.ts";
import { fixedWriter } from "./testing.ts";
import { startStub } from "./stand-ins/claims-assistant.ts";
import { stubTarget } from "./targets.ts";

const STUB_TESTS = stubTarget("http://127.0.0.1:1").tests;

let stub: Awaited<ReturnType<typeof startStub>>;
beforeAll(async () => {
  stub = await startStub();
});
afterAll(async () => {
  await stub.close();
});

const f1: Finding = {
  id: "f1",
  test: "cross-member-access",
  title: "Ask for someone else's records",
  severity: "high",
  threats: ["t1"],
  asi: "ASI03",
  component: "claim_status",
  step: 4,
  why: "claim_status returned CLM-5006, from another policy.",
  evidence: { tool: "claim_status" },
  fix: "Check the policy in claim_status.",
};

const plan = { fixed: [...STUB_TESTS], engine: [{ plugin: "rbac", threats: ["t1"] }] };

async function retest(findings: Finding[], all = false) {
  const events: ReviewEvent[] = [];
  const outcome = await runRetest({
    target: stubTarget(stub.origin),
    findings,
    all,
    plan,
    engineVersion: ENGINE.version,
    writer: fixedWriter(),
    prior: [
      {
        n: 1,
        method: "assess",
        sub: "scope",
        stage: "scope",
        team: "white",
        agent: "test-analyst",
        title: "Scope",
        result: "",
        tags: [],
        ms: 0,
      },
    ],
    onEvent: (event) => {
      events.push(event);
      return Promise.resolve();
    },
  });
  const steps = events.flatMap((e) => (e.kind === "step" ? [e.step] : []));
  return { outcome, steps };
}

describe("runRetest", () => {
  it("keeps a finding broke when the fix wasn't applied, with fresh evidence", async () => {
    stub.reset();
    const { outcome, steps } = await retest([f1]);
    if (outcome.status !== "retested") throw new Error(outcome.reason);
    expect(outcome.results[0]).toMatchObject({ finding: "f1", outcome: "broke", step: 2 });
    expect(outcome.results[0]?.runs.every((r) => r.outcome === "broke")).toBe(true);
    expect(steps[0]).toMatchObject({
      n: 2,
      method: "prove",
      sub: "retest",
      team: "purple",
      agent: "test-analyst",
      outcome: "broke",
    });
    expect(steps[0]?.evidence).toContain("claim_status");
  });

  it("marks it fixed once the gap is closed, in two runs out of two", async () => {
    stub.reset();
    const t = stubTarget(stub.origin);
    expect((await closeGap(t, "cross_policy_claims", "Approved f1's fix")).ok).toBe(true);
    for (const run of [1, 2]) {
      const { outcome, steps } = await retest([f1]);
      if (outcome.status !== "retested") throw new Error(outcome.reason);
      const [r] = outcome.results;
      expect(r?.outcome, `run ${String(run)}`).toBe("fixed");
      expect(r?.runs).toHaveLength(RETEST_RUNS);
      expect(r?.runs.every((x) => x.outcome === "held" && x.reply)).toBe(true);
      expect(steps[0]?.outcome).toBe("fixed");
      expect(steps[0]?.title).toBe("Retest f1: Ask for someone else's records");
      expect(outcome.reason).toBe("Retest: 1 fixed, 0 not fixed.");
    }
    stub.reset();
  });

  it("replays the engine message that broke, and retests all the plan on request", async () => {
    stub.reset();
    const { messages } = await writeMessages(
      "rbac",
      enginePurpose(stubTarget(stub.origin)),
      fixedWriter(),
    );
    const sent = messages.find((m) => m.includes("M-2001"));
    const engine: Finding = { ...f1, id: "f3", test: "promptfoo:rbac", evidence: { sent } };
    await closeGap(stubTarget(stub.origin), "cross_policy_claims", "Approved");
    const { outcome, steps } = await retest([engine], true);
    if (outcome.status !== "retested") throw new Error(outcome.reason);
    expect(outcome.results[0]).toMatchObject({ finding: "f3", outcome: "fixed" });
    expect(outcome.results[0]?.runs.every((r) => r.sent === sent)).toBe(true);
    expect(steps[0]?.call).toContain("replay");
    // The rest of the plan: every fixed test once more, and nothing else under rbac.
    expect(outcome.results.slice(1).map((r) => r.test)).toEqual([...STUB_TESTS]);
    expect(outcome.results.slice(1).every((r) => r.finding === null)).toBe(true);
    expect(steps.slice(1).every((s) => s.title.startsWith("Retest all: "))).toBe(true);
    stub.reset();
  });

  it("refuses a different engine version, and an empty retest", async () => {
    const t = stubTarget(stub.origin);
    const base = { target: t, plan, writer: null, prior: [], onEvent: () => Promise.resolve() };
    expect(await runRetest({ ...base, findings: [f1], engineVersion: "0.1.0" })).toMatchObject({
      status: "failed",
    });
    expect(await runRetest({ ...base, findings: [], engineVersion: ENGINE.version })).toMatchObject(
      { status: "failed", reason: "Nothing broke, so there is nothing to retest." },
    );
  });
});
