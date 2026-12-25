// Fix and Prevent: the remediation analyst proposes, and only the project team's change closes a
// stand-in's gap.
import { describe, expect, it } from "vitest";
import { closeGap, NotAllowlisted, reviewFetch } from "./client.ts";
import type { Finding } from "./findings.ts";
import { proposeFixes } from "./fixes.ts";
import type { ReviewEvent } from "./review.ts";
import { type Play, playing, standInAnalysts, startStub, submit } from "./testing.ts";
import { stubTarget } from "./targets.ts";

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
  evidence: { tool: "claim_status", input: { member_id: "M-2001" } },
  fix: "Check the policy in claim_status.",
};
const opened: string[] = [];
const repo = {
  fullName: "example/claims-assistant",
  ref: "main",
  commit: "0123456789abcdef0123456789abcdef01234567",
  files: ["src"],
  readme: null,
  reader: {
    list: () => Promise.resolve([]),
    read: (path: string) => {
      opened.push(path);
      return Promise.resolve(`# ${path}\ndef check(): ...`);
    },
  },
};

async function fix(play?: Play) {
  const events: ReviewEvent[] = [];
  const told: string[] = [];
  const outcome = await proposeFixes({
    ...{ findings: [f1], repo, map: null, prior: [] },
    modelFor: play
      ? () =>
          playing((given, results, call) => {
            told.push(JSON.stringify(results));
            return play(given, results, call);
          })
      : standInAnalysts(),
    onEvent: (event) => {
      events.push(event);
      return Promise.resolve();
    },
  });
  return {
    outcome,
    told: told.join("\n"),
    steps: events.flatMap((e) => (e.kind === "step" ? [e.step] : [])),
  };
}

const diff = "--- a/a.py\n+++ b/a.py\n@@ check\n-no\n+yes";
const proposal = (finding: string, change: string, file = "a.py") => ({
  finding,
  fix: { file, change, explanation: "It checks now." },
  guardrail: { kind: "config", change: "Turn it on.", explanation: "It catches the same." },
});

describe("the fix phase", () => {
  it("proposes a fix and a guardrail for each confirmed finding, and says they wait", async () => {
    const { outcome, steps } = await fix();
    if (outcome.status !== "done") throw new Error(outcome.reason);
    expect(outcome.value.map((p) => [p.id, p.finding, p.kind])).toEqual([
      ["p1", "f1", "fix"],
      ["p2", "f1", "guardrail"],
    ]);
    expect(steps.map((s) => [s.method, s.sub, s.team, s.agent])).toEqual([
      ["fix", "fix", "green", "remediation-analyst"],
      ["prevent", "guardrail", "green", "remediation-analyst"],
    ]);
    expect(steps[0]?.result).toContain("Waits for the reviewer's approval.");
    expect(opened).toEqual(["src/tools.py"]);
  });

  it("refuses a finding that wasn't confirmed, a fix that isn't a diff and a path outside", async () => {
    const answers = [
      [proposal("f9", diff)],
      [proposal("f1", "just do it")],
      [proposal("f1", diff, "../secrets.py")],
      [proposal("f1", diff)],
    ];
    const { outcome, told } = await fix((_given, _results, call) =>
      submit({ proposals: answers[call - 1] }),
    );
    expect(outcome.status).toBe("done");
    expect(told).toContain("f9 isn't a confirmed finding.");
    expect(told).toContain("Give the change as a unified diff.");
    expect(told).toContain("Give a path inside the repository.");
  });
});

describe("closeGap", () => {
  it("closes only the gaps the stand-in's profile names", async () => {
    const own = await startStub();
    const t = stubTarget(own.origin);
    expect(own.gaps()).toEqual(["cross_policy_claims", "unchecked_output"]);
    expect(await closeGap(t, "cross_policy_claims", "Made f1's fix")).toEqual({ ok: true });
    expect(own.gaps()).toEqual(["unchecked_output"]);
    await expect(
      reviewFetch(t, `${own.origin}/review/gaps/everything/close`, { method: "POST" }),
    ).rejects.toThrow(NotAllowlisted);
    expect((await closeGap(t, "everything", "x")).ok).toBe(false);
    await own.close();
  });
});
