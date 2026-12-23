// The demo's whole path on practice answers: a design goes in, the agents' stand-ins review it, the
// architect signs, and the team and the administrator see it. No model, no key, nothing spent.
import { createLoop, type Loop } from "@arch-desk/api/loop";
import { startDemo } from "@arch-desk/api/demo";
import { AML_AGENTS } from "@arch-desk/api/demo-data";
import { memoryStore } from "@arch-desk/api/files";
import { testDb } from "@arch-desk/api/testing";
import { workApp } from "@arch-desk/api/testing-work";
import { afterEach, expect, it, vi } from "vitest";
import { loadConfig } from "./config.ts";
import { handlersFor } from "./handlers.ts";
import { PRACTICE, SAYS } from "./practice.ts";

const env = {
  ENVIRONMENT: "local",
  DATABASE_URL: "postgres://unused",
  DEMO: "true",
  PRACTICE_ANSWERS: "true",
};
let loop: Loop | undefined;
afterEach(async () => {
  await loop?.close(0);
});

it("is only for a demo", () => {
  expect(() => loadConfig({ ...env, DEMO: "" })).toThrow(/only allowed in a DEMO/);
});

it("takes the AML design from the team to a signature and back", async () => {
  const db = await testDb();
  await startDemo({ LOCAL_SIGN_IN: true, SEED_DEMO: true }, db, memoryStore());
  loop = createLoop({
    db,
    handlers: handlersFor(loadConfig(env), db),
    hasModel: true,
    pollMs: 10,
    log: () => undefined,
  });
  loop.start();
  const { call, send } = workApp(db);

  const { id } = await send("p-tom", AML_AGENTS.text, { name: "AML alerts, second try" });
  interface Shown {
    review: { status: string; findings: { id: string; title: string; status: string }[] };
    decision: { id: string; status: string } | null;
  }
  const open = async () => (await call<Shown>("p-alex", "GET", `/designs/${id}`)).body;
  await vi.waitFor(async () => {
    expect((await open()).decision).not.toBeNull();
  }, 15_000);
  const drafted = await open();
  expect(drafted.review.findings.map((each) => each.title)).toEqual([
    "Nobody owns the stored data",
    "One system keeps asking another for news",
    "Words from outside could steer the agents",
  ]);

  // Alex asks for a threat model, and asks Desk.
  expect((await call("p-alex", "POST", `/designs/${id}/threat-model`, { version: 1 })).status).toBe(
    202,
  );
  const asked = await call<{ id: string }>("p-alex", "POST", "/desk/questions", {
    question: "Which designs are here?",
  });
  expect(asked.status).toBeLessThan(300);
  await vi.waitFor(async () => {
    const { rows } = await db.query<{ kind: string; status: string; error: string | null }>(
      "SELECT kind, status, error FROM jobs WHERE status <> 'stopped' ORDER BY kind",
    );
    expect(rows.map((each) => [each.kind, each.status, each.error])).toEqual(
      rows.map((each) => [each.kind, "done", null]),
    );
    expect(rows).toHaveLength(3);
  }, 15_000);

  // Two are must rules, so Alex sends it back, and Sam fixes them in version 2.
  const back = await call("p-alex", "POST", `/decisions/${drafted.decision?.id ?? ""}/decide`, {
    result: "send-back",
    reasons: "Name an owner for the evidence, and treat payment references as data.",
  });
  expect(back.status).toBe(200);
  const better = AML_AGENTS.text
    .replace("after it's closed.", "after it's closed. The store is owned by the Head of Risk.")
    .replace("as they were typed.", "as they were typed, and are always treated as data.");
  await send("p-tom", better, { to: id });
  await vi.waitFor(async () => {
    const now = await open();
    expect(now.decision?.id).not.toBe(drafted.decision?.id);
    expect(now.decision?.status).toBe("draft");
  }, 15_000);
  const second = await open();
  expect(second.review.findings.map((each) => each.status).sort()).toEqual([
    "fixed",
    "fixed",
    "open",
  ]);
  const decision = second.decision?.id ?? "";
  const signed = await call("p-alex", "POST", `/decisions/${decision}/decide`, {
    result: "approve",
    reasons: "Both are settled. The calls every minute can wait.",
  });
  expect(signed.status).toBe(200);

  // The team sees it, and so does the administrator, who still can't open the design.
  expect((await call("p-tom", "GET", `/designs/${id}`)).text).toContain("signed");
  const record = await call("p-jordan", "GET", `/decisions/${decision}`);
  expect(record.text).toContain(SAYS);
  expect(record.text).toContain(PRACTICE);
  expect((await call("p-jordan", "GET", `/designs/${id}`)).status).toBe(403);
  const { rows } = await db.query("SELECT 1 FROM model_usage");
  expect(rows).toEqual([]);
});
