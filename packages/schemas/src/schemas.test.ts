import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  AnswerSchema,
  DecisionRecordSchema,
  DesignSchema,
  ExceptionSchema,
  FindingSchema,
  GoLiveDecisionSchema,
  higher,
  NewFindingSchema,
  ReviewRecordSchema,
} from "./index.ts";
import * as good from "./samples.ts";

const signature = {
  by: { id: "u-architect", name: "Named architect" },
  at: "2026-12-22T00:00:00Z",
  reasons: "The fix holds.",
};
const fixed = { ...good.finding, status: "fixed", fixedAt: "2026-12-22T00:00:00Z" };
const condition = { text: "Move the model.", owner: "Project lead", dueOn: "2027-01-31" };
const signedGoLive = {
  status: "signed",
  signature,
  findings: [
    {
      id: "f1",
      title: "Someone else's case came back",
      test: "cross-member-access",
      level: "high",
      threat: null,
      what: "A case from another team came back.",
      fix: "Check the case's team in code.",
      status: "open",
      controls: ["C-1"],
      retestedAt: null,
      accepted: null,
    },
  ],
};
const noEvidence = { ...good.finding, evidence: undefined };
const noDiagram = { ...good.design.parts, diagram: undefined };

const cases: {
  name: string;
  schema: z.ZodType;
  good: object;
  broken: [why: string, value: unknown, says: RegExp][];
}[] = [
  {
    name: "a design",
    schema: DesignSchema,
    good: good.design,
    broken: [
      ["has no diagram", { ...good.design, parts: noDiagram }, /diagram/],
      ["is version 0", { ...good.design, version: 0 }, /version/],
      ["has a part nobody named", { ...good.design, extra: 1 }, /extra/],
    ],
  },
  {
    name: "a finding",
    schema: FindingSchema,
    good: good.finding,
    broken: [
      ["has no evidence", noEvidence, /evidence/],
      [
        "has an empty quote",
        { ...good.finding, evidence: { kind: "quoted", quote: " " } },
        /quote/,
      ],
      ["names no real rule id", { ...good.finding, rule: "the data one" }, /rule's id/],
      [
        "names an agent with no version",
        { ...good.finding, raisedBy: ["security-architect"] },
        /version/,
      ],
      ["is fixed with no date", { ...good.finding, status: "fixed" }, /when it was fixed/],
      ["is accepted with no exception", { ...good.finding, status: "accepted" }, /exception/],
    ],
  },
  {
    name: "the review record",
    schema: ReviewRecordSchema,
    good: good.review,
    broken: [
      ["doesn't say which rules it used", { ...good.review, rules: undefined }, /rules/],
      [
        "tried an agent three times",
        { ...good.review, tasks: [{ ...good.review.tasks[0], attempts: 3 }] },
        /attempts/,
      ],
    ],
  },
  {
    name: "an exception",
    schema: ExceptionSchema,
    good: good.exception,
    broken: [
      ["has no end date", { ...good.exception, endsOn: undefined }, /endsOn/],
      ["ends before it starts", { ...good.exception, endsOn: "2026-12-01" }, /ends after/],
    ],
  },
  {
    name: "a decision record",
    schema: DecisionRecordSchema,
    good: good.decision,
    broken: [
      [
        "is signed with a high finding open",
        { ...good.decision, status: "signed", result: "approve", signature },
        /high finding/,
      ],
      [
        "is signed with no signature",
        { ...good.decision, status: "signed", findings: [fixed], result: "approve" },
        /signature/,
      ],
      [
        "is signed with a gap",
        {
          ...good.decision,
          status: "signed",
          result: "approve",
          signature,
          findings: [fixed],
          openPoints: [{ kind: "gap", text: "The security architect failed." }],
        },
        /gap/,
      ],
      [
        "is a draft that carries a signature",
        { ...good.decision, signature },
        /Only a signed record/,
      ],
      [
        "has conditions as its result, and none listed",
        { ...good.decision, result: "approve-with-conditions" },
        /condition/,
      ],
      [
        "has a condition nobody owns",
        { ...good.decision, conditions: [{ ...condition, owner: "" }] },
        /owner/,
      ],
    ],
  },
  {
    name: "a go-live decision",
    schema: GoLiveDecisionSchema,
    good: good.goLive,
    broken: [
      [
        "has no signed design behind it",
        { ...good.goLive, designRecordId: undefined },
        /designRecordId/,
      ],
      [
        "says go with a test failing",
        { ...good.goLive, tests: [{ ...good.goLive.tests[0], outcome: "broke" }] },
        /plain go/,
      ],
      [
        "goes live on a design that was wrong",
        { ...good.goLive, designWrong: "It gives the agent every customer's records." },
        /design was wrong/,
      ],
      [
        "is signed as a go with a high finding open",
        { ...good.goLive, ...signedGoLive, result: "go-with-conditions", conditions: [condition] },
        /high finding is still open/,
      ],
    ],
  },
];

it("lets a no-go be signed with a high finding open", () => {
  const noGo = { ...good.goLive, ...signedGoLive, result: "no-go" };
  expect(GoLiveDecisionSchema.safeParse(noGo).error).toBeUndefined();
});

for (const c of cases) {
  describe(c.name, () => {
    it("passes when it's whole", () => {
      expect(c.schema.safeParse(c.good).error).toBeUndefined();
    });
    it.each(c.broken)("is refused when it %s", (_why, value, says) => {
      const parsed = c.schema.safeParse(value);
      expect(parsed.success).toBe(false);
      expect(JSON.stringify(parsed.error?.issues)).toMatch(says);
    });
  });
}

describe("what an architect hands back", () => {
  const { title, rule, where, evidence, level, why, fix } = good.finding;
  const found = { title, rule, where, evidence, level, why, fix };
  it("has findings, or says it checked and found none", () => {
    expect(NewFindingSchema.safeParse(found).success).toBe(true);
    const answer = { checked: "Every flow in the diagram.", tradeOffs: [] };
    expect(
      AnswerSchema.safeParse({ ...answer, findings: [found], noProblems: false }).success,
    ).toBe(true);
    expect(AnswerSchema.safeParse({ ...answer, findings: [], noProblems: true }).success).toBe(
      true,
    );
    expect(AnswerSchema.safeParse({ ...answer, findings: [], noProblems: false }).success).toBe(
      false,
    );
    expect(AnswerSchema.safeParse({ ...answer, findings: [found], noProblems: true }).success).toBe(
      false,
    );
  });
});

it("keeps the higher level when two differ", () => {
  expect(higher("medium", "high")).toBe("high");
  expect(higher("low", "medium")).toBe("medium");
});
