// A design from the queue to a draft, with the real workflow, the real database code and
// stand-ins for the five agents' models.
import { architect } from "@arch-desk/architecture";
import { type Answers, found, standInTeam } from "@arch-desk/architecture/testing";
import type { Agent, LanguageModel, ModelChoice } from "@arch-desk/engine";
import { onePage } from "@arch-desk/checks/testing";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setFeature } from "./catalogue.ts";
import type { Db } from "./db.ts";
import { designReview } from "./design-runner.ts";
import { DESIGN_REVIEW, designs } from "./designs.ts";
import { type FileStore, memoryStore } from "./files.ts";
import { latest } from "./jobs.ts";
import { createLoop, type Loop } from "./loop.ts";
import { chooseModel } from "./model-choice.ts";
import { testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";

const ORG = "health-assist";
const overseas = {
  title: "Names leave the country",
  rule: RULE.id,
  where: "Data",
  evidence: { kind: "worked-out" as const, reasoning: "The model is hosted overseas." },
  level: "high" as const,
  why: "The rule keeps them home.",
  fix: "Use a model at home.",
};

let db: Db;
const loops: Loop[] = [];
beforeEach(async () => {
  db = await testDb();
  await sampleRules(db, ORG);
});
afterEach(async () => {
  await Promise.all(loops.splice(0).map((loop) => loop.close(0)));
  await db.close();
});

async function work(
  over: Record<string, Answers> = {},
  modelsFor: (choice: ModelChoice) => (agent: Agent) => LanguageModel = () =>
    standInTeam([RULE], over),
  files?: FileStore,
) {
  const loop = createLoop({
    db,
    handlers: { [DESIGN_REVIEW]: designReview({ modelsFor, ...(files && { files }) }) },
    hasModel: true,
    pollMs: 10,
    log: () => undefined,
  });
  loops.push(loop);
  loop.start();
  await loop.idle();
  await loop.close();
}
const submission = { ...good.design, missing: [], files: [], byId: "p-tom" };
async function submit(files: { name: string; sha256: string; bytes: number }[] = []) {
  const store = designs(db);
  const design = { name: "Case summaries", teamId: "claims", aiSystem: true };
  const at = await store.submit(ORG, design, { ...submission, files });
  return { id: at.id, review: await store.startReview(ORG, at.id, 1, good.review.rules) };
}
const state = async (reviewId: string) => {
  const store = designs(db);
  const review = await store.review(ORG, reviewId);
  const decision = (await store.decisions(ORG)).find((each) => each.reviewId === reviewId);
  return { review, decision, job: await latest(db, { kind: DESIGN_REVIEW, ref: reviewId }) };
};

describe("a design's review", () => {
  it("goes from the queue to a draft that names every agent, model and version", async () => {
    const { review } = await submit();
    await work({ "security-architect": () => found(overseas) });
    const { review: after, decision, job } = await state(review.id);
    expect(job?.status).toBe("done");
    expect(after).toMatchObject({ status: "drafted", gaps: [] });
    expect(after?.briefs).toHaveLength(4);
    expect(after?.tasks.every((task) => task.status === "done" && task.tokens > 0)).toBe(true);
    expect(decision?.record).toMatchObject({
      status: "draft",
      result: "send-back",
      findings: [{ id: "F-01", rule: RULE.id, raisedBy: [architect("security-architect").ref] }],
      versions: { rules: good.review.rules, models: [expect.any(String)] },
    });
    expect(decision?.record.versions.agents).toHaveLength(5);
  });

  it("gives the enterprise architect the list of systems only while Portfolio Team is on", async () => {
    const done = await submit();
    await work();
    const before = (await state(done.review.id)).decision;
    expect(before?.record.versions).not.toHaveProperty("systems");
    await designs(db).sign(ORG, before?.record.id ?? "", {
      result: "approve",
      conditions: [],
      reasons: "It fits.",
      byId: "p-alex",
      byName: "Alex Chen",
    });

    // Another design that does the same job as the signed one.
    const seen: string[] = [];
    const listed: Answers = (given) => {
      seen.push(given.part("known-systems"));
      return seen.at(-1)?.includes(`${done.id}: Case summaries`)
        ? found({ ...overseas, title: "A second summary tool", where: "Summary" })
        : { findings: [], checked: "All.", noProblems: true };
    };
    const off = await submit();
    await work({ "enterprise-architect": listed });
    expect((await state(off.review.id)).decision?.record.findings).toEqual([]);

    await setFeature(db, { orgId: ORG, feature: "portfolio-team", on: true, byId: "p-jordan" });
    const on = await submit();
    await work({ "enterprise-architect": listed });
    const caught = (await state(on.review.id)).decision?.record;
    expect(caught?.findings).toMatchObject([{ title: "A second summary tool" }]);
    // The record says which list it had.
    expect(caught?.versions.systems).toEqual({ version: good.review.rules.version, count: 1 });
    expect(seen).toEqual(["", expect.stringContaining(`${done.id}: Case summaries`)]);
  });

  it("stops with no draft when an agent fails twice, then carries on once it's fixed", async () => {
    const { id, review } = await submit();
    const down: Answers = () => {
      throw new Error("The model is down.");
    };
    await work({ "domain-architect": down });
    const stopped = await state(review.id);
    expect(stopped.review).toMatchObject({
      status: "stopped",
      gaps: [expect.stringContaining("The domain architect failed twice.")],
    });
    expect(stopped.decision).toBeUndefined();
    expect(stopped.job?.status).toBe("stopped");

    await designs(db).carryOn(ORG, id, "p-alex");
    expect((await state(review.id)).review).toMatchObject({ status: "queued", gaps: [] });
    // Only the step that failed and the join are left to do.
    await work({ "enterprise-architect": down, "security-architect": down });
    expect((await state(review.id)).review?.status).toBe("drafted");
    await expect(designs(db).carryOn(ORG, id, "p-alex")).rejects.toThrow("hasn't stopped");
  });

  it("reviews the next version against the last one's findings, and marks one fixed", async () => {
    const { id, review } = await submit();
    await work({ "security-architect": () => found(overseas) });
    const first = (await state(review.id)).decision;
    await designs(db).sendBack(ORG, first?.record.id ?? "", {
      reasons: "Move the model home.",
      byId: "p-alex",
    });
    await designs(db).resubmit(ORG, id, submission);
    const next = await designs(db).startReview(ORG, id, 2, good.review.rules);
    let past = "";
    await work({
      "chief-architect": (given, call) => {
        past ||= given.part("past-decisions").startsWith("DR") ? given.part("past-decisions") : "";
        return call === 1
          ? {
              architects: ["enterprise", "domain", "solution", "security"].map((name) => ({
                agent: `${name}-architect`,
                rules: [RULE.id],
                focus: "The data.",
              })),
            }
          : {
              summary: "The model has moved home.",
              groups: [],
              disagreements: [],
              earlier: [{ id: "F-01", now: "fixed", sameAs: null, why: "It runs at home now." }],
            };
      },
    });
    expect(past).toContain("on version 1: sent back. Move the model home.");
    const { decision } = await state(next.id);
    expect(decision?.record).toMatchObject({
      result: "approve",
      findings: [{ id: "F-01", status: "fixed" }],
      openPoints: [],
    });
  });

  it("shows a PDF's own pages to the two who read the diagram, and says so when it can't", async () => {
    const files = memoryStore();
    const pdf = await files.put(ORG, onePage(["24 750 Summary", "12 700 It sorts alerts."]));
    const shown = new Set<string>();
    const watching = () => {
      const team = standInTeam([RULE], {});
      return (agent: Agent) => {
        const model = team(agent) as Extract<LanguageModel, { specificationVersion: "v4" }>;
        const doStream: typeof model.doStream = (options) => {
          if (JSON.stringify(options.prompt).includes('"filename":"SD.pdf"')) shown.add(agent.name);
          return model.doStream(options);
        };
        return { ...model, doStream };
      };
    };
    const note = async (id: string) =>
      (
        await db.query<{ pdf_note: string | null }>(
          "SELECT pdf_note FROM design_reviews WHERE id = $1",
          [id],
        )
      ).rows[0]?.pdf_note;
    const whole = await submit([{ name: "SD.pdf", ...pdf }]);
    await work({}, watching, files);
    expect([...shown].sort()).toEqual(["security-architect", "solution-architect"]);
    expect(await note(whole.review.id)).toBeNull();

    shown.clear();
    const gone = await submit([{ name: "SD.pdf", sha256: "0".repeat(64), bytes: 10 }]);
    await work({}, watching, files);
    const big = await submit([{ name: "SD.pdf", ...pdf, bytes: 11_000_000 }]);
    await work({}, watching, files);
    expect(shown.size).toBe(0);
    expect(await note(gone.review.id)).toMatch(/couldn't be opened/);
    expect(await note(big.review.id)).toMatch(/too big/);
    // Its words are still read, so the review goes ahead.
    expect((await state(gone.review.id)).job?.status).toBe("done");
  });

  it("runs on the model the organisation picked, and stops when it can't be used", async () => {
    await chooseModel(db, ORG, { all: "another-model" }, "p-jordan");
    const { review } = await submit();
    const asked: ModelChoice[] = [];
    await work({}, (choice) => {
      asked.push(choice);
      return () => {
        throw new Error("chief-architect@1.0.0 has no accuracy score on it.");
      };
    });
    expect(asked).toEqual([{ all: "another-model" }]);
    expect((await state(review.id)).review).toMatchObject({
      status: "stopped",
      gaps: [expect.stringContaining("no accuracy score")],
    });
  });
});
