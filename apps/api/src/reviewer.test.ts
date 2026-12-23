// The reviewer: reads a design, adds a finding and recommends a decision. Only an approver decides.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";
import type { Db } from "./db.ts";
import { startDemo } from "./demo.ts";
import type { DesignPage } from "./design-view.ts";
import { memoryStore } from "./files.ts";
import type { Home } from "./home.ts";
import { testDb } from "./testing.ts";
import { workCaller } from "./testing-work.ts";

const SEEDED = loadConfig({
  ENVIRONMENT: "local",
  SESSION_KEY: "s".repeat(64),
  DATA_KEY: "k".repeat(64),
  WEB_ORIGINS: "https://desk.example.org",
  DATABASE_URL: "postgres://not-used-in-tests",
  LOCAL_SIGN_IN: "true",
  SEED_DEMO: "true",
});
const [NOAH, ALEX, SAM] = ["p-noah", "p-alex", "p-tom"] as const;

let db: Db;
let call: ReturnType<typeof workCaller>;
beforeEach(async () => {
  db = await testDb();
  call = workCaller(db);
  await startDemo(SEEDED, db, memoryStore());
});
afterEach(() => db.close());

const page = async (who: string) => (await call<DesignPage>(who, "GET", "/designs/D-0006")).body;
const decisionId = async () => (await page(ALEX)).decision?.id ?? "";
const toDo = async (who: string) =>
  (await call<Home>(who, "GET", "/home")).body.namedArchitect?.toSign ?? [];

/** A rule the review used, and a finding that breaks it. */
async function finding(strength: "must" | "should", over: object = {}) {
  const { rules } = (
    await call<{ rules: { id: string; strength: string }[] }>(NOAH, "GET", "/standards")
  ).body;
  return {
    title: "Nobody owns the alert rules",
    rule: rules.find((each) => each.strength === strength)?.id ?? "",
    where: "The whole design",
    evidence: { kind: "worked-out", reasoning: "No section names an owner." },
    level: strength === "must" ? "high" : "medium",
    why: "Rules go stale when nobody looks after them.",
    fix: "Name an owner.",
    ...over,
  };
}

describe("a reviewer", () => {
  it("adds a finding that weighs on the draft, with their name on it", async () => {
    const id = await decisionId();
    const before = (await page(ALEX)).decision;
    const added = await call<{ finding: string }>(
      NOAH,
      "POST",
      `/decisions/${id}/findings`,
      await finding("should"),
    );
    expect(added.status).toBe(201);
    const { review, decision } = await page(ALEX);
    expect(review?.findings.find((each) => each.id === added.body.finding)).toMatchObject({
      ...{ status: "open", level: "medium", raisedBy: [], addedBy: { name: "Noah Williams" } },
    });
    // Its fix is suggested as a condition, and a page opened before can't be signed.
    expect(decision?.says?.conditions).toHaveLength((before?.says?.conditions.length ?? 0) + 1);
    expect(decision?.revision).toBe((before?.revision ?? 0) + 1);
  });

  it("can only make the suggested decision stricter", async () => {
    const id = await decisionId();
    const must = await finding("must");
    expect(
      (await call(NOAH, "POST", `/decisions/${id}/findings`, { ...must, level: "low" })).status,
    ).toBe(409);
    expect((await call(NOAH, "POST", `/decisions/${id}/findings`, must)).status).toBe(201);
    const { decision } = await page(ALEX);
    expect(decision?.says?.result).toBe("send-back");
    expect(decision?.blocks.map((each) => each.reason)).toEqual(["high-open"]);
  });

  it("has to quote the design's own words, and a rule the review used", async () => {
    const id = await decisionId();
    const quote = { kind: "quoted", quote: "These words are nowhere in the design." };
    for (const wrong of [{ evidence: quote }, { rule: "STD-999" }]) {
      const given = await finding("should", wrong);
      expect((await call(NOAH, "POST", `/decisions/${id}/findings`, given)).status).toBe(409);
    }
  });

  it("recommends a decision, which the approver sees and the team doesn't", async () => {
    const id = await decisionId();
    expect((await toDo(NOAH)).map((each) => each.id)).toContain("D-0006");
    const at = `/decisions/${id}/recommendation`;
    const said = { result: "approve-with-conditions", note: "Fine once references are masked." };
    expect((await call(NOAH, "PUT", at, { ...said, revision: 99 })).status).toBe(409);
    expect((await call(NOAH, "PUT", at, { ...said, result: "send-back" })).status).toBe(204);
    expect((await call(NOAH, "PUT", at, said)).status).toBe(204);
    const theirs = [
      { ...said, by: "Noah Williams", mine: false, at: expect.any(String) as string },
    ];
    expect((await page(ALEX)).decision?.recommendations).toEqual(theirs);
    expect((await page(SAM)).decision).toMatchObject({ says: null, recommendations: [] });
    // It's off the reviewer's list, and still on the approver's, who hears what was said.
    expect((await toDo(NOAH)).map((each) => each.id)).not.toContain("D-0006");
    const waiting = (await toDo(ALEX)).find((each) => each.id === "D-0006");
    expect(waiting?.draft?.recommended).toEqual([{ by: "Noah Williams", result: said.result }]);
  });

  it("can't sign, set conditions, accept a risk or send back", async () => {
    const id = await decisionId();
    const reasons = "Looks right.";
    for (const [method, path, body] of [
      ["POST", `/decisions/${id}/decide`, { result: "approve", reasons }],
      ["POST", `/decisions/${id}/decide`, { result: "send-back", reasons }],
      ["PUT", `/decisions/${id}/draft`, { revision: 1, conditions: [] }],
      ["POST", `/decisions/${id}/findings/F-03/accept`, { reason: "Ok", endsOn: "2030-01-01" }],
    ] as const) {
      expect((await call(NOAH, method, path, body)).status).toBe(403);
    }
    expect((await page(ALEX)).decision?.status).toBe("draft");
  });

  it("isn't needed for the approver to decide", async () => {
    const id = await decisionId();
    const sent = await call(ALEX, "POST", `/decisions/${id}/decide`, {
      ...{ result: "send-back", reasons: "Mask the references first." },
    });
    expect(sent.status).toBe(200);
    const late = await call(NOAH, "PUT", `/decisions/${id}/recommendation`, {
      ...{ result: "approve", note: "Fine." },
    });
    expect(late.status).toBe(409);
  });
});
