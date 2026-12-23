// Designs, findings and signed records (#78): what's saved, and what can never change after.
import { accountable } from "./accountable.ts";
import { DecisionRecordSchema, type Finding } from "@arch-desk/schemas";
import * as good from "@arch-desk/schemas/samples";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "./db.ts";
import { type Draft, DesignRefused, designs, sha256, type Submission } from "./designs.ts";
import { folderStore } from "./files.ts";
import { testDb } from "./testing.ts";
import { sampleRules } from "./testing-designs.ts";

const ORG = "health-assist";
const TEAM = { name: "Case summaries", teamId: "claims", aiSystem: true };
const architect = { byId: "p-alex", byName: "Alex Reid" };

const submission = (extra: Partial<Submission> = {}): Submission => ({
  source: good.design.source,
  stage: "design",
  parts: good.design.parts,
  missing: [],
  text: good.design.text,
  files: [{ name: "design.md", sha256: "a".repeat(64), bytes: 10 }],
  byId: "p-tom",
  ...extra,
});
const draft: Draft = {
  draftedBy: "chief-architect@1.0.0",
  draftedAt: "2026-12-21T00:10:00Z",
  conditions: [],
  summary: good.decision.summary,
  openPoints: good.decision.openPoints,
  result: "send-back",
  tradeOffs: [],
  agents: ["security-architect@1.0.0"],
  models: ["a-model"],
};
const fixed: Finding = { ...good.finding, status: "fixed", fixedAt: "2026-12-22T00:00:00Z" };

let db: Db;
let store: ReturnType<typeof designs>;
beforeEach(async () => {
  db = await testDb();
  store = designs(db);
  await sampleRules(db, ORG);
});
afterEach(() => db.close());

/** Takes a design as far as a draft that's waiting for the named architect. */
async function drafted(found: Finding[], design?: { id: string }) {
  const at = design
    ? await store.resubmit(ORG, design.id, submission())
    : await store.submit(ORG, TEAM, submission());
  const review = await store.startReview(ORG, at.id, at.version, good.review.rules);
  const decision = await store.draft(review, found, draft);
  return { ...at, review, decision };
}
const approve = (id: string, extra = {}) =>
  store.sign(ORG, id, {
    result: "approve",
    conditions: [],
    reasons: "The fix holds.",
    ...architect,
    ...extra,
  });
const refusal = async (work: Promise<unknown>) => {
  const error: unknown = await work.then(
    () => null,
    (e: unknown) => e,
  );
  return error instanceof DesignRefused ? error.reason : error;
};

describe("a design", () => {
  it("keeps every version as it was sent, with who sent it and when", async () => {
    const { id } = await store.submit(ORG, TEAM, submission({ missing: ["data"], parts: {} }));
    expect(id).toMatch(/^D-\d{4}$/);
    await store.resubmit(ORG, id, submission({ text: "Second try" }));
    expect(await store.version(ORG, id, 1)).toMatchObject({
      missing: ["data"],
      sha256: sha256(good.design.text),
    });
    expect(await store.version(ORG, id)).toMatchObject({
      version: 2,
      text: "Second try",
      submittedBy: { id: "p-tom", name: "Sam Rivera" },
      stage: "design",
    });
    expect(await store.list(ORG)).toMatchObject([{ id, version: 2, review: null }]);
    expect(await store.version("bank-assist", id)).toBeNull();
    await expect(db.query("UPDATE design_versions SET body = 'x'")).rejects.toThrow(
      /only ever added/,
    );
    await expect(db.query("DELETE FROM design_files")).rejects.toThrow(/only ever added/);
  });

  it("isn't reviewed until it's whole, and takes no new version while it's under review", async () => {
    const part = await store.submit(ORG, TEAM, submission({ missing: ["data"] }));
    expect(await refusal(store.startReview(ORG, part.id, 1, good.review.rules))).toBe("not-ready");
    const whole = await store.submit(ORG, TEAM, submission());
    await store.startReview(ORG, whole.id, 1, good.review.rules);
    expect(await refusal(store.resubmit(ORG, whole.id, submission()))).toBe("not-ready");
  });

  it("can be taken back to fix before anyone decides, and the first version is kept", async () => {
    const at = await drafted([good.finding]);
    await store.resubmit(ORG, at.id, submission({ text: "Fixed" }));
    expect(await refusal(approve(at.decision))).toBe("decided");
    expect(await store.version(ORG, at.id, 1)).toMatchObject({ text: good.design.text });
    expect(await store.decision(ORG, at.decision)).toMatchObject({
      record: { status: "sent-back", signature: null },
      sentBack: { by: "Sam Rivera", reasons: expect.stringContaining("Taken back") as string },
    });
    const { rows } = await db.query<{ actor_id: string }>(
      "SELECT actor_id FROM audit_log WHERE action = 'decision.take-back'",
    );
    expect(rows).toEqual([{ actor_id: "p-tom" }]);
  });
});

describe("signing", () => {
  it("is refused over an open high finding, a gap, or a medium with no condition", async () => {
    const high = await drafted([good.finding]);
    expect(await refusal(approve(high.decision))).toBe("high-open");

    const gap = await drafted([fixed]);
    await store.progress(gap.review.id, { gaps: ["The security reviewer failed twice."] });
    expect(await refusal(approve(gap.decision))).toBe("gap");

    const medium = await drafted([{ ...good.finding, level: "medium" }]);
    expect(await refusal(approve(medium.decision))).toBe("wrong");
    const conditions = [{ text: "Move the model.", owner: "Sam Rivera", dueOn: "2027-01-31" }];
    const signed = await approve(medium.decision, {
      result: "approve-with-conditions",
      conditions,
    });
    expect(signed.record).toMatchObject({ status: "signed", conditions });
  });

  it("is refused to anyone who submitted any version of the design", async () => {
    const first = await drafted([good.finding]);
    await store.sendBack(ORG, first.decision, { reasons: "Move the model.", byId: "p-alex" });
    const at = await store.resubmit(ORG, first.id, submission({ byId: "p-mei" }));
    const review = await store.startReview(ORG, at.id, at.version, good.review.rules);
    const id = await store.draft(review, [fixed], draft);
    for (const byId of ["p-tom", "p-mei"]) {
      expect(await refusal(approve(id, { byId }))).toBe("own-design");
    }
    expect((await approve(id)).record.status).toBe("signed");
  });

  it("goes through once a high finding is accepted until a date, as an exception", async () => {
    const { decision } = await drafted([good.finding]);
    const accept = (endsOn: string) =>
      store.acceptFinding(ORG, decision, "F-01", {
        reason: "March release.",
        endsOn,
        byId: "p-alex",
      });
    expect(await refusal(accept("2020-01-01"))).toBe("wrong");
    const exception = await accept("2027-03-31");
    expect(await refusal(accept("2027-03-31"))).toBe("decided");
    const { record } = await approve(decision);
    expect(record.findings[0]).toMatchObject({ status: "accepted", exceptionId: exception });
    expect(record.openPoints).toEqual([]);

    // Someone answers for the risk first, and it isn't whoever gives it longer.
    const extend = { reason: "Slipped.", byId: "p-alex" };
    expect(await refusal(store.extendException(ORG, exception, extend))).toBe("wrong");
    await accountable(db).ownException(ORG, exception, "p-tom", "p-alex");
    const longer = await store.extendException(ORG, exception, {
      reason: "Slipped.",
      byId: "p-alex",
    });
    expect(longer.endsOn).toBe("2027-04-30");
    expect(await store.exceptions(ORG)).toMatchObject([
      { id: longer.id, extends: exception, riskOwner: { name: "Sam Rivera" } },
    ]);
    expect(
      await refusal(store.extendException(ORG, exception, { reason: "x", byId: "p-alex" })),
    ).toBe("missing");
    await expect(db.query("UPDATE design_exceptions SET ends_on = '2030-01-01'")).rejects.toThrow(
      /only ever added/,
    );
  });
});

describe("rejecting a design", () => {
  const reject = (decision: string) =>
    store.sign(ORG, decision, {
      ...{ result: "reject", conditions: [], reasons: "It shouldn't be built at all." },
      ...{ byId: "p-alex", byName: "Alex Reid" },
    });

  it("is signed with a high finding open, isn't an approval, and ends the design", async () => {
    const { id, decision, review } = await drafted([good.finding]);
    const { record, sha256: print } = await reject(decision);
    expect(record).toMatchObject({ status: "rejected", result: "reject", conditions: [] });
    expect(record.signature?.reasons).toBe("It shouldn't be built at all.");
    expect(print).toMatch(/^[0-9a-f]{64}$/);
    expect((await store.pack(ORG, decision))?.html).toContain("Reject");
    expect((await store.review(ORG, review.id))?.status).toBe("rejected");
    expect((await store.list(ORG, undefined, id))[0]).toMatchObject({
      column: "signed",
      who: { turn: "nobody", says: "Rejected." },
    });
    expect(await store.decisions(ORG, { statuses: ["signed"] })).toEqual([]);
    expect(await store.decisions(ORG, { outcome: "reject" })).toHaveLength(1);
    expect(await refusal(drafted([fixed], { id }))).toBe("decided");
    await expect(db.query("UPDATE decision_records SET reasons = 'x'")).rejects.toThrow(/locked/);
    await expect(db.query("DELETE FROM design_findings")).rejects.toThrow(/locked/);
  });

  it("leaves an earlier version approved, and that one can still move on", async () => {
    const { id, decision } = await drafted([fixed]);
    await approve(decision);
    const next = await drafted([good.finding], { id });
    expect((await reject(next.decision)).record.replaces).toBeNull();
    expect((await store.decision(ORG, decision))?.record.status).toBe("signed");
    const third = await drafted([fixed], { id });
    expect((await approve(third.decision)).record.replaces).toBe(decision);
  });
});

describe("a signed record", () => {
  it("can't change, apart from its status and the link to what replaced it", async () => {
    const { id, decision, review } = await drafted([fixed]);
    const signed = await approve(decision);
    expect(DecisionRecordSchema.parse(signed.record).signature?.by.name).toBe("Alex Reid");
    const { rows } = await db.query<{ issued: string }>("SELECT issued FROM decision_records");
    expect(sha256(rows[0]?.issued ?? "")).toBe(signed.sha256);

    for (const change of [
      "UPDATE decision_records SET issued = '{}'",
      "UPDATE decision_records SET reasons = 'Changed my mind'",
      "UPDATE decision_records SET decided_by = 'p-tom'",
      "UPDATE decision_records SET status = 'draft', issued = NULL, sha256 = NULL, decided_by = NULL",
      `UPDATE decision_records SET status = 'superseded', replaced_by = '${decision}', reasons = 'x'`,
      "DELETE FROM decision_records",
      "TRUNCATE decision_records CASCADE",
      "UPDATE design_reviews SET rules_version = 1",
      "DELETE FROM design_reviews",
      "UPDATE design_findings SET level = 'low'",
      "DELETE FROM design_findings",
    ]) {
      await expect(db.query(change), change).rejects.toThrow(/locked|kept/);
    }
    await expect(store.draft(review, [good.finding], draft)).rejects.toThrow();
    expect(await refusal(approve(decision))).toBe("decided");
    expect(await refusal(store.sendBack(ORG, decision, { reasons: "x", byId: "p-alex" }))).toBe(
      "decided",
    );

    // A newer version's record takes its place, and both stay.
    const next = await drafted([fixed], { id });
    const second = await approve(next.decision);
    expect(second.record.replaces).toBe(decision);
    const old = await store.decision(ORG, decision);
    expect(old?.record).toEqual({
      ...signed.record,
      status: "superseded",
      replacedBy: next.decision,
    });
    expect(old?.sha256).toBe(signed.sha256);
    await expect(
      db.query(
        `UPDATE decision_records SET status = 'signed', replaced_by = NULL WHERE id = '${decision}'`,
      ),
    ).rejects.toThrow(/locked/);
  });

  it("keeps a sent-back draft and its findings on the trail", async () => {
    const { decision } = await drafted([good.finding]);
    await store.sendBack(ORG, decision, { reasons: "Move the model.", byId: "p-alex" });
    expect(await store.decision(ORG, decision)).toMatchObject({
      record: { status: "sent-back", findings: [{ id: "F-01", status: "open" }], signature: null },
      sentBack: { by: "Alex Reid", reasons: "Move the model." },
    });
    await expect(db.query("DELETE FROM decision_records")).rejects.toThrow(/locked/);
  });

  it("puts every step in the audit log, with ids and never the design's words", async () => {
    const { decision } = await drafted([fixed]);
    await approve(decision);
    const { rows } = await db.query<{ action: string; detail: unknown }>(
      "SELECT action, detail FROM audit_log WHERE action ~ '^(design|decision)' ORDER BY id",
    );
    expect(rows.map((row) => row.action)).toEqual([
      "design.submit",
      "decision.sign",
      "decision.pack",
    ]);
    expect(JSON.stringify(rows)).not.toContain("customer's name");
  });
});

describe("file storage", () => {
  it("keeps files by fingerprint, apart for each organisation, and notices a changed one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "files-"));
    try {
      const files = folderStore(dir);
      const bytes = new TextEncoder().encode("A design");
      const saved = await files.put(ORG, bytes);
      expect(saved).toEqual({ sha256: sha256("A design"), bytes: 8 });
      expect(new TextDecoder().decode(await files.get(ORG, saved.sha256))).toBe("A design");
      expect(await readdir(join(dir, ORG))).toEqual([saved.sha256]);
      await expect(files.get("bank-assist", saved.sha256)).rejects.toThrow();
      await expect(files.get(ORG, "../../etc/passwd")).rejects.toThrow(/fingerprint/);
      await expect(files.put("../up", bytes)).rejects.toThrow(/organisation/);
      await writeFile(join(dir, ORG, saved.sha256), "Changed");
      await expect(files.get(ORG, saved.sha256)).rejects.toThrow(/has changed/);
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
