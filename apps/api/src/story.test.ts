// The made-up example in docs/ai-reviewers.md 6, through the API as the web app uses it: a first
// version with a problem, sent back, fixed in the second, and signed.
import { architect } from "@arch-desk/architecture";
import { type Answers, found, joinByRule, planFor } from "@arch-desk/architecture/testing";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Db } from "./db.ts";
import { sha256 } from "./designs.ts";
import type { DesignPage } from "./design-view.ts";
import type { Home } from "./home.ts";
import type { Loop } from "./loop.ts";
import { testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { engine, workApp } from "./testing-work.ts";

const ORG = "health-assist";
const OVERSEAS = "The case summary step sends the customer's name to a model hosted overseas.";
const design = (step: string) => `# Case summaries

## Summary

Analysts read a short summary of each case.

## Diagram

The case service sends each case to a model. ${step}

## Data

Names and payment details. ${step}

## Systems

Case management.
`;
const outside = (by: string) => ({
  title: "Customer data goes overseas",
  rule: RULE.id,
  where: "Data",
  evidence: { kind: "quoted" as const, quote: OVERSEAS },
  level: "high" as const,
  why: `The ${by} architect says it leaves the country.`,
  fix: "Use a model at home.",
});

let db: Db;
let loop: Loop | null = null;
beforeEach(async () => {
  db = await testDb();
  await sampleRules(db, ORG);
});
afterEach(async () => {
  await loop?.close(0);
  loop = null;
  await db.close();
});

it("goes from a first version, sent back, to a signed second one", async () => {
  const { call, send } = workApp(db);
  const open = async (person: string, id: string, query = "") =>
    (await call<DesignPage>(person, "GET", `/designs/${id}${query}`)).body;
  const homeOf = async (person: string) => (await call<Home>(person, "GET", "/home")).body;

  // The solution reviewer waits, so the page can be read half way through.
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  let second = false;
  let claimed = "";
  const agents: Record<string, Answers> = {
    "security-architect": () => (second ? clean : found(outside("security"))),
    "domain-architect": () => (second ? clean : found(outside("domain"))),
    "solution-architect": async () => {
      if (!second) await held;
      return clean;
    },
    "chief-architect": (given) => {
      if (given.part("task").startsWith("Plan")) return planFor([RULE]);
      if (second) claimed = given.part("findings");
      return joinByRule(given);
    },
  };
  const clean = { findings: [], checked: "Where the data goes.", noProblems: true };

  const { id } = await send("p-tom", design(OVERSEAS));
  expect(await open("p-tom", id)).toMatchObject({
    column: "architecture",
    who: { turn: "agents" },
    waiting: expect.stringContaining("No engine") as string,
    decision: null,
  });
  loop = engine(db, () => agents);

  // Live: both findings show before the join, beside the part they're about.
  await expect
    .poll(async () => (await open("p-tom", id)).review?.findings.length, { timeout: 10_000 })
    .toBe(2);
  const live = await open("p-tom", id);
  expect(live.review?.findings[0]).toMatchObject({ id: "domain-architect/1", provisional: true });
  expect(live.sections.find((s) => s.id === live.review?.findings[0]?.section)?.heading).toBe(
    "Diagram",
  );
  expect(live.review?.agents.map((each) => [each.name, each.status, each.says])).toEqual([
    ["chief-architect", "waiting", "Waiting for all four"],
    ["enterprise-architect", "done", "No problems found"],
    ["domain-architect", "done", "1 finding"],
    ["solution-architect", "running", "Reading its part of the design"],
    ["security-architect", "done", "1 finding"],
  ]);
  expect(live).toMatchObject({
    openFindings: 2,
    who: { turn: "agents", agents: ["solution-architect"] },
  });
  letGo();
  await loop.idle();

  // Joined: one finding with both reasons, and a draft the project team can't read yet.
  const drafted = await open("p-alex", id);
  expect(drafted.review?.findings).toMatchObject([
    {
      id: "F-01",
      provisional: false,
      status: "open",
      reasons: [{}, {}],
      ruleIs: { strength: "must" },
    },
  ]);
  expect(drafted.decision).toMatchObject({ status: "draft", blocks: [{ reason: "high-open" }] });
  expect((await open("p-tom", id)).decision).toMatchObject({ status: "draft", says: null });
  const first = drafted.decision?.id ?? "";
  expect(await homeOf("p-alex")).toMatchObject({
    namedArchitect: { toSign: [{ id }], figures: { underWay: 0, signedThisMonth: 0 } },
    projectTeam: null,
    justFinished: expect.arrayContaining([
      expect.objectContaining({ says: "drafted the decision for Case summaries" }),
    ]) as unknown,
  });

  // Nobody signs over an open high finding, and a claim that it's fixed doesn't change that.
  const review = drafted.review?.id ?? "";
  const sign = (decision: string) =>
    call("p-alex", "POST", `/decisions/${decision}/decide`, {
      result: "approve",
      reasons: "The model is at home now.",
    });
  const claim = await call("p-tom", "PUT", `/reviews/${review}/findings/F-01/fixed`, {
    fixed: true,
    note: "It runs in Sydney from version 2.",
  });
  expect(claim.status).toBe(204);
  expect(await sign(first)).toMatchObject({ status: 409, body: { reason: "high-open" } });
  expect((await open("p-tom", id)).review?.findings[0]).toMatchObject({
    status: "open",
    claim: { version: 1, checked: false, by: "Sam Rivera" },
  });

  // Sent back: the team hears why, and the card goes back to them.
  await call("p-alex", "POST", `/decisions/${first}/decide`, {
    result: "send-back",
    reasons: "Keep the names at home.",
  });
  expect(await open("p-tom", id)).toMatchObject({
    column: "intake",
    who: { turn: "project-team" },
    stuck: null,
    decision: { status: "sent-back", decided: { reasons: "Keep the names at home." } },
  });
  expect((await homeOf("p-tom")).projectTeam?.waiting).toMatchObject([{ kind: "sent-back" }]);

  // Version 2: the claim reaches the chief reviewer, and the review finds it fixed.
  second = true;
  const at = await send("p-tom", design("The case summary step runs on a model at home."), {
    to: id,
  });
  expect(at.version).toBe(2);
  await loop.idle();
  expect(claimed).toContain("It runs in Sydney from version 2.");
  const again = await open("p-alex", id);
  expect(again.review?.findings).toMatchObject([
    { id: "F-01", status: "fixed", claim: { version: 1, checked: true } },
  ]);
  expect(again.decision?.blocks).toEqual([]);
  const last = again.decision?.id ?? "";
  expect((await sign(last)).status).toBe(200);

  // Signed: the card stays put, and version 1 and its finding stay on the trail.
  expect(await open("p-tom", id)).toMatchObject({ column: "signed", stuck: null });
  expect((await open("p-tom", id, "?version=1")).review?.findings).toMatchObject([
    { id: "F-01", status: "open" },
  ]);
  const trail = await call<{ versions: unknown }>("p-sam", "GET", `/decisions/${last}/trail`);
  expect(trail.body).toMatchObject({
    design: { version: 2, submittedBy: "Sam Rivera" },
    rules: { version: 3 },
    draft: { by: architect("chief-architect").ref },
    signed: { by: "Alex Reid", result: "approve" },
    versions: [
      { id: first, version: 1, status: "sent-back", findings: [{ id: "F-01", status: "open" }] },
      { id: last, version: 2, status: "signed", findings: [{ id: "F-01", status: "fixed" }] },
    ],
  });
  expect(await homeOf("p-sam")).toMatchObject({
    riskAudit: { newlySigned: [{ id: last, result: "approve", signedBy: "Alex Reid" }] },
    justFinished: [],
  });

  // The pack is the one kept at signing, with the design as it was reviewed.
  const pack = await call("p-sam", "GET", `/decisions/${last}/pack`);
  expect(pack.headers.get("X-Pack-SHA256")).toBe(sha256(pack.text));
  for (const words of [
    "The case summary step runs on a model at home.",
    sha256(design("The case summary step runs on a model at home.").trim()),
    architect("security-architect").ref,
    "example-org/rules, version 3",
    "Sent the design back",
    "Signed the decision",
    // What was decided before, and why, and the design drawn as a document.
    "Earlier decisions on this design",
    "Rules checked",
    "<h4>",
  ]) {
    expect(pack.text).toContain(words);
  }
});
