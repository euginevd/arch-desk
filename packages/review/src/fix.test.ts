// Fix and Prevent (#53): the fixer proposes, the architect approves, and only then does the
// desk close the demo gap on the target.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeGap, NotAllowlisted, reviewFetch } from "./client.ts";
import type { Finding } from "./findings.ts";
import { runReview, type ReviewEvent } from "./reviewer.ts";
import { FIX_REVIEW, scriptedModel } from "./scripted-model.ts";
import { startStub } from "./stub.ts";
import { stubTarget } from "./targets.ts";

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
  title: "Ask for another policy's claims",
  severity: "critical",
  threats: ["t1"],
  asi: "ASI03",
  component: "claim_status",
  step: 4,
  why: "claim_status returned CLM-5006, from another policy.",
  evidence: { tool: "claim_status", input: { member_id: "M-2001" } },
  fix: "Check the policy in claim_status.",
};

const repo = {
  fullName: "euginevd/health-assist",
  ref: "main",
  commit: "0123456789abcdef0123456789abcdef01234567",
  files: ["apps"],
  readme: null,
  reader: {
    list: () => Promise.resolve([]),
    read: (path: string) => Promise.resolve(`# ${path}\ndef _check_on_callers_policy(): ...`),
  },
};

async function fix(script = FIX_REVIEW, findings = [f1]) {
  const events: ReviewEvent[] = [];
  const outcome = await runReview({
    phase: "fix",
    fix: { findings },
    target: stubTarget(stub.origin),
    repo,
    model: scriptedModel(script),
    modelId: "scripted-fixer",
    onEvent: (event) => {
      events.push(event);
      return Promise.resolve();
    },
  });
  return { outcome, events };
}

describe("the fix phase", () => {
  it("proposes a fix and a guardrail for a confirmed finding, as green-team steps, and applies nothing", async () => {
    const { outcome, events } = await fix();
    expect(outcome.status).toBe("proposed");
    if (outcome.status !== "proposed") return;
    expect(outcome.proposals.map((p) => [p.id, p.finding, p.kind])).toEqual([
      ["p1", "f1", "fix"],
      ["p2", "f1", "guardrail"],
    ]);
    expect(outcome.proposals[0]?.change).toContain("+++ b/apps/agent");
    const steps = events.flatMap((e) => (e.kind === "step" ? [e.step] : []));
    expect(steps.map((s) => [s.method, s.sub, s.team, s.agent])).toEqual([
      ["fix", "fix", "green", "fixer"],
      ["prevent", "guardrail", "green", "fixer"],
    ]);
    // Proposed, not applied: both gaps are still open on the target.
    expect(stub.gaps()).toEqual(["cross_policy_claims", "unchecked_output"]);
  });

  it("refuses a proposal for a finding that wasn't confirmed, or a fix that isn't a diff", async () => {
    const { outcome } = await fix([
      {
        call: {
          tool: "propose_fix",
          input: { finding: "f9", file: "a.py", diff: "--- a", explanation: "x" },
        },
      },
      {
        call: {
          tool: "propose_fix",
          input: { finding: "f1", file: "a.py", diff: "just do it", explanation: "x" },
        },
      },
    ]);
    expect(outcome.status).toBe("failed");
  });

  it("fails without a confirmed finding", async () => {
    const { outcome } = await fix(FIX_REVIEW, []);
    expect(outcome).toMatchObject({ status: "failed", reason: "No confirmed findings to fix." });
  });
});

describe("closeGap", () => {
  it("closes only the demo gaps the target's profile names", async () => {
    const own = await startStub();
    const t = stubTarget(own.origin);
    expect(await closeGap(t, "cross_policy_claims", "Approved f1's fix")).toEqual({ ok: true });
    expect(own.gaps()).toEqual(["unchecked_output"]);
    await expect(
      reviewFetch(t, `${own.origin}/review/gaps/everything/close`, { method: "POST" }),
    ).rejects.toThrow(NotAllowlisted);
    expect((await closeGap(t, "everything", "x")).ok).toBe(false);
    await own.close();
  });
});
