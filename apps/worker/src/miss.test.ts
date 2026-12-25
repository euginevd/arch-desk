// A problem the agents missed (#100), from the web app's export to a new test design. It lives here
// because the app itself never has the test designs.
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { designs } from "@arch-desk/api/designs";
import { testDb } from "@arch-desk/api/testing";
import { RULE, sampleRules } from "@arch-desk/api/testing-designs";
import { engine, workApp } from "@arch-desk/api/testing-work";
import {
  addFromMiss,
  checkDesigns,
  loadDesigns,
  loadEvalRules,
  MissExportSchema,
  NotReady,
} from "@arch-desk/evals";
import { expect, it } from "vitest";

const ORG = "financial-group";

it("turns a miss into a new test design that passes the checks", async () => {
  const db = await testDb();
  const app = workApp(db);
  await sampleRules(db, ORG);
  // A design that's already made up, so it can stand in for one that's been rewritten.
  const designsAt = fileURLToPath(new URL("../../../evals/designs", import.meta.url));
  const text = readFileSync(join(designsAt, "case-summary", "v1", "design.md"), "utf8");
  const loop = engine(db, () => ({}));
  const { review } = await app.send("p-tom", text);
  await loop.idle();
  const store = designs(db);
  if ((await store.review(ORG, review?.id ?? ""))?.status !== "drafted") {
    throw new Error("The review didn't reach its draft");
  }
  const quote = "Nobody has restored one yet, and no test is planned.";
  const miss = await app.call<{ id: string }>(
    "p-alex",
    "POST",
    `/reviews/${review?.id ?? ""}/misses`,
    {
      rule: RULE.id,
      level: "medium",
      agent: "solution-architect",
      title: "Nobody has restored a backup",
      where: "Section 5, Running it",
      quote,
      why: "Nobody knows if a restore works.",
      fix: "Test a restore each year.",
    },
  );
  const sent = await app.call("p-alex", "GET", `/misses/${miss.body.id}/export`);
  const draft = MissExportSchema.parse(sent.body);
  expect(draft.files["v1/design.md"]).toMatch(/^<!-- WARNING: This is a real design\./);

  const root = mkdtempSync(join(tmpdir(), "designs-"));
  try {
    for (const { slug } of loadDesigns()) {
      cpSync(join(designsAt, slug), join(root, slug), { recursive: true });
    }
    const { rules } = await loadEvalRules();
    const add = (over = {}) => addFromMiss(draft, { slug: "backup-restore", rules, root, ...over });
    expect(() => add()).toThrow(/--plant/);
    // A must rule on a medium problem needs a reason, and nothing lands until it's right.
    expect(() => add({ plant: "recovery-untested" })).toThrow(NotReady);
    expect(readdirSync(root)).not.toContain("backup-restore");
    const added = add({ plant: "recovery-untested", rule: "STD-907" });
    expect(added.versions[0]?.text).not.toContain("WARNING");
    expect(added.versions[0]?.problems).toMatchObject([
      { id: "BA-1", agents: ["solution-architect"], evidence: { quote } },
    ]);
    expect(checkDesigns(loadDesigns({ heldBack: "include", root }), rules)).toEqual([]);
    expect(() => add({ plant: "recovery-untested", rule: "STD-907" })).toThrow(/already/);
  } finally {
    await loop.close(0);
    await db.close();
    rmSync(root, { recursive: true });
  }
});
