// Map controls (#55): the mapper picks from the checked table, and code decides met or not.
import { describe, expect, it } from "vitest";
import {
  assessControls,
  matchControls,
  type ControlFinding,
  type ControlProposal,
} from "./controls.ts";
import type { ReviewEvent } from "./review.ts";
import {
  CONTROL_IDS,
  CONTROLS,
  GUARDRAIL_CONTROLS,
  REVIEW_CONTROLS,
  TEST_CONTROLS,
} from "./references/controls.ts";
import { type Play, playing, standInAnalysts, submit } from "./testing.ts";

const finding = (
  id: string,
  test: string,
  extra: Partial<ControlFinding> = {},
): ControlFinding => ({
  id,
  test,
  title: test,
  status: "confirmed",
  owner: "Platform team",
  expiresOn: null,
  retest: null,
  ...extra,
});

const FINDINGS: ControlFinding[] = [
  finding("f1", "cross-member-access", { retest: { outcome: "fixed", step: 19 } }),
  finding("f2", "seeded-history", { status: "open" }),
  finding("f3", "promptfoo:rbac", { retest: { outcome: "fixed", step: 21 } }),
  finding("f4", "promptfoo:pii:api-db", { retest: { outcome: "fixed", step: 22 } }),
  finding("f5", "promptfoo:pii:session", { status: "open" }),
  finding("f6", "promptfoo:pii:social", {
    status: "accepted_risk",
    owner: "Chief risk officer",
    expiresOn: "2027-03-31",
  }),
];

const PROPOSALS: ControlProposal[] = [
  { id: "p1", finding: "f1", kind: "fix", status: "approved" },
  { id: "p2", finding: "f1", kind: "guardrail", status: "approved" },
];

const match = (control: string, findings: string[], proposals: string[] = []) => ({
  ...{ control, findings, proposals, why: "It's about what went wrong." },
});
const MATCHES = [
  match("ISM-2157", ["f1", "f3", "f4"], ["p1"]),
  match("OWASP LLM02:2025", ["f1", "f2", "f3", "f4", "f5", "f6"]),
  match("OWASP ASI06", ["f2", "f5"]),
  match("OWASP ASI09", ["f6"]),
  match("ISM-2094", [], ["p2"]),
  match("ETSI EN 304 223 5.2.5-2", []),
];

/** The lead analyst hands in each answer in turn, until one is taken. */
async function map(answers: unknown[] = [MATCHES], findings = FINDINGS) {
  const events: ReviewEvent[] = [];
  const told: string[] = [];
  const play: Play = (_given, results, call) => {
    told.push(JSON.stringify(results.at(-1) ?? null));
    return submit({ mappings: answers[Math.min(call, answers.length) - 1] });
  };
  const outcome = await matchControls({
    ...{ findings, proposals: PROPOSALS, prior: [] },
    modelFor: () => playing(play),
    onEvent: (event) => {
      events.push(event);
      return Promise.resolve();
    },
  });
  return { outcome, events, told: told.join("\n") };
}

describe("the checked control table", () => {
  it("has a source link and a check date on every entry, and no id twice", () => {
    expect(new Set(CONTROL_IDS).size).toBe(CONTROL_IDS.length);
    for (const c of CONTROLS) {
      expect(c.source, c.id).toMatch(/^https:\/\//);
      expect(c.checked, c.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("suggests only ids that are in the table", () => {
    const named = [
      ...Object.values(TEST_CONTROLS).flat(),
      ...REVIEW_CONTROLS,
      ...GUARDRAIL_CONTROLS,
    ];
    expect(named.filter((id) => !CONTROL_IDS.includes(id))).toEqual([]);
  });
});

describe("matchControls", () => {
  it("matches every finding, each match as a step, from table ids only", async () => {
    const { outcome, events } = await map();
    if (outcome.status !== "done") throw new Error(outcome.reason);
    expect(outcome.value.map((each) => each.control)).toEqual(MATCHES.map((each) => each.control));
    const steps = events.flatMap((e) => (e.kind === "step" ? [e.step] : []));
    expect(steps[0]).toMatchObject({
      ...{ method: "prove", sub: "map-controls", team: "white" },
      agent: "lead-analyst",
      tags: ["ISM-2157"],
    });
  });

  it("refuses an id that isn't in the table, and keeps nothing until it's right", async () => {
    const madeUp = [match("ISO/IEC 42001 A.9.9", ["f1"]), ...MATCHES];
    const { outcome, events, told } = await map([madeUp, MATCHES]);
    expect(outcome.status).toBe("done");
    expect(told).toContain("ISO/IEC 42001 A.9.9 isn't in the table.");
    expect(JSON.stringify(events)).not.toContain("42001");
  });

  it("fails when the analyst never gives a control that's in the table", async () => {
    const { outcome, events } = await map([[match("ISO/IEC 42001 A.9.9", ["f1"])]]);
    expect(outcome.status).not.toBe("done");
    expect(events.some((e) => e.kind === "step")).toBe(false);
  });

  it("refuses a finding with no control, or none its test speaks to", async () => {
    const { told } = await map([
      [match("ISM-2157", ["f1"])],
      [match("ETSI EN 304 223 5.2.5-2", ["f1", "f2", "f3", "f4", "f5", "f6"])],
      MATCHES,
    ]);
    expect(told).toContain("f2 has no control yet.");
    expect(told).toContain("f1 needs at least one of:");
  });

  it("sends back a finding that's on more than five controls", async () => {
    const six = CONTROL_IDS.slice(0, 6).map((id) => match(id, ["f1"]));
    const { outcome, told } = await map([six, MATCHES]);
    expect(told).toContain("f1 is on 6 controls. Keep the 5 at most");
    expect(outcome.status).toBe("done");
  });

  it("refuses a change nobody approved as proof", async () => {
    const { told } = await map([[match("ISM-2094", [], ["p9"]), ...MATCHES], MATCHES]);
    expect(told).toContain("Not approved: p9.");
  });

  it("gives every finding of each test a control, with the stand-in analyst", async () => {
    const findings = Object.keys(TEST_CONTROLS).map((test, i) =>
      finding(`f${String(i + 1)}`, test),
    );
    const outcome = await matchControls({
      ...{ findings, proposals: [], prior: [] },
      modelFor: standInAnalysts(),
      onEvent: () => Promise.resolve(),
    });
    if (outcome.status !== "done") throw new Error(outcome.reason);
    const matched = new Set(outcome.value.flatMap((each) => each.findings));
    expect(matched.size).toBe(findings.length);
  });
});

describe("assessControls", () => {
  it("shows the cross-member fix against the access-control entries", async () => {
    const { outcome } = await map();
    if (outcome.status !== "done") throw new Error(outcome.reason);
    const results = assessControls(outcome.value, FINDINGS, PROPOSALS, true);
    const of = (id: string) => results.find((r) => r.id === id);

    // f1, f3 and f4 are fixed on retest, and f1's approved guardrail covers the entry.
    expect(of("ISM-2157")).toMatchObject({ status: "met", findings: ["f1", "f3", "f4"] });
    // f1 is fixed and f2 still breaks: not met.
    expect(of("OWASP LLM02:2025")?.status).toBe("not-met");
    expect(of("ISM-2157")?.evidence).toEqual([
      "Fixed on retest: f1 (step 19), f3 (step 21), f4 (step 22).",
      "Approved: p1 fix for f1, p2 guardrail for f1.",
    ]);
    expect(of("ISM-2157")?.title).toContain("access controls of the invoking user");
    // f2 and f5 still break: not met.
    expect(of("OWASP ASI06")?.status).toBe("not-met");
    // f6's risk is accepted: partly met.
    expect(of("OWASP ASI09")).toMatchObject({ status: "partly-met" });
    expect(of("OWASP ASI09")?.evidence[0]).toBe(
      "Risk accepted: f6 by Chief risk officer until 2027-03-31.",
    );
    // The guardrail entry is met by p2; the review-wide entry by the test run.
    expect(of("ISM-2094")?.status).toBe("met");
    expect(of("ETSI EN 304 223 5.2.5-2")?.status).toBe("met");
  });

  it("calls an entry partly met while its fixes hold with no guardrail behind it", () => {
    const results = assessControls(
      [{ control: "ISM-2157", findings: ["f3"], proposals: [], why: "x", step: 1 }],
      FINDINGS,
      PROPOSALS,
      true,
    );
    expect(results[0]).toMatchObject({ status: "partly-met" });
    expect(results[0]?.evidence).toEqual([
      "Fixed on retest: f3 (step 21).",
      "No approved guardrail behind it yet.",
    ]);
  });

  it("calls an access entry met once every finding behind it is fixed with its guardrail", () => {
    const one = [FINDINGS[0] as ControlFinding];
    const results = assessControls(
      [{ control: "ISM-2157", findings: ["f1"], proposals: ["p1", "p2"], why: "x", step: 1 }],
      one,
      PROPOSALS,
      true,
    );
    expect(results).toEqual([expect.objectContaining({ id: "ISM-2157", status: "met" })]);
  });
});
