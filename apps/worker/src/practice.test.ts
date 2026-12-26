// The demo's whole path on practice answers: a design goes in, the agents' stand-ins review it, the
// architect signs, and the team and the chief architect see it. No model, no key, nothing spent.
import { createLoop, type Loop } from "@arch-desk/api/loop";
import { startDemo } from "@arch-desk/api/demo";
import { AML_AGENTS } from "@arch-desk/api/demo-data";
import {
  DESIGN_CHECKER,
  DESIGN_WRITER,
  designWriter,
  writerCalled,
} from "@arch-desk/api/draft-writer";
import type { DraftView } from "@arch-desk/api/drafts";
import { ON_SUBSCRIPTION, setFeature } from "@arch-desk/api/features";
import { engineStatus } from "@arch-desk/api/jobs";
import { memoryStore } from "@arch-desk/api/files";
import { GO_LIVE_REVIEW } from "@arch-desk/api/reviews";
import { testDb } from "@arch-desk/api/testing";
import { workApp } from "@arch-desk/api/testing-work";
import type { Agent } from "@arch-desk/engine";
import { afterEach, expect, it, vi } from "vitest";
import { loadConfig } from "./config.ts";
import { engineFor, handlersFor, writerFor } from "./handlers.ts";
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

it("writes a design into the template, checks it in private and sends it", async () => {
  const db = await testDb();
  await startDemo({ LOCAL_SIGN_IN: true, SEED_DEMO: true }, db, memoryStore());
  loop = createLoop({
    ...{ db, handlers: handlersFor(loadConfig(env), db), hasModel: true, pollMs: 10 },
    log: () => undefined,
  });
  loop.start();
  await vi.waitFor(async () => {
    expect((await engineStatus(db)).running).toBe(true);
  });
  const { call } = workApp(db);
  const own = [
    "# AML agents",
    "## Background\n\nAgents read each alert and draft a note.",
    "## Architecture\n\nAlerts go to the agents, then to an analyst.",
    "## Information\n\nEvidence is kept for seven years after the case is closed.",
    "## Integrations\n\nThe agents ask the case store every minute for new alerts.",
    "## Version history\n\n1.0, first draft.",
  ].join("\n\n");
  const form = new FormData();
  form.set("name", "AML agents");
  form.append("files", new File([own], "AML agents.md"));
  const { body: draft } = await call<DraftView>("p-tom", "POST", "/drafts", form);
  const done = async (ready: (now: DraftView) => boolean) => {
    let now = draft;
    await vi.waitFor(async () => {
      now = (await call<DraftView>("p-tom", "GET", `/drafts/${draft.id}`)).body;
      expect(ready(now)).toBe(true);
    }, 15_000);
    return now;
  };
  const written = await done((now) => now.rewrite !== null);
  const filled = written.sections.filter((each) => each.text).map((each) => each.id);
  expect(filled).toEqual(["summary", "diagram", "data", "systems"]);
  expect(written.rewrite?.left.map((each) => each.under)).toEqual(["Version history"]);

  expect((await call("p-tom", "POST", `/drafts/${draft.id}/check`)).status).toBe(202);
  const looked = await done((now) => now.check?.status === "done");
  expect(looked.check?.points.map((each) => each.title)).toContain("Nobody owns the stored data");
  // It's Sam's alone.
  expect((await call("p-alex", "GET", `/drafts/${draft.id}`)).status).toBe(403);
});

it("hands the real model to the design writer alone, and only when it's switched on", () => {
  const key = { ANTHROPIC_API_KEY: "not-a-key" };
  const given = (over: object, agent: Agent) => {
    const model = writerFor(loadConfig({ ...env, ...over }))(agent);
    return typeof model === "string" ? model : model.modelId;
  };
  const on = (over: object, name: string) => given(over, { ...designWriter(), name });
  const help = { ...key, WRITING_HELP: "true" };
  expect(on(help, DESIGN_WRITER)).toBe(designWriter().model);
  for (const name of [DESIGN_CHECKER, "security-architect"]) {
    expect(on(help, name)).toBe(PRACTICE);
  }
  // Only to write sections. Its other jobs stay on rules in code.
  expect(given(help, writerCalled("finding-answerer"))).toBe(PRACTICE);
  expect(given(help, writerCalled("section-rewriter"))).toBe(PRACTICE);
  expect(on(key, DESIGN_WRITER)).toBe(PRACTICE);
  // The owner's plan comes first, so nothing is spent on the key. Without either, it won't start.
  const via = (over: object) => {
    const model = writerFor(loadConfig({ ...env, ...over }))(designWriter());
    return typeof model === "string" ? model : model.provider;
  };
  const plan = { WRITING_HELP: "true", CLAUDE_CODE_OAUTH_TOKEN: "not-a-token" };
  expect(via({ ...plan, ...key })).toBe("claude-plan");
  expect(via(plan)).toBe("claude-plan");
  expect(on(plan, DESIGN_CHECKER)).toBe(PRACTICE);
  expect(via(help)).not.toBe("claude-plan");
  expect(() => loadConfig({ ...env, WRITING_HELP: "true" })).toThrow(
    /needs CLAUDE_CODE_OAUTH_TOKEN/,
  );
});

it("moves everything to the owner's plan while its switch is on, and never to the key", async () => {
  const db = await testDb();
  await startDemo({ LOCAL_SIGN_IN: true, SEED_DEMO: true }, db, memoryStore());
  const orgId = (await db.query<{ id: string }>("SELECT id FROM organisations")).rows[0]?.id ?? "";
  const flip = (on: boolean) =>
    setFeature(db, { orgId, feature: ON_SUBSCRIPTION, on, byId: "p-jordan" });
  const key = { ANTHROPIC_API_KEY: "not-a-key" };
  const plan = { CLAUDE_CODE_OAUTH_TOKEN: "not-a-token" };
  const engine = engineFor(loadConfig({ ...env, ...plan }), db);
  const keyOnly = engineFor(loadConfig({ ...env, ...key }), db);
  const real = engineFor(
    loadConfig({ ...env, ...key, ...plan, DEMO: "", PRACTICE_ANSWERS: "" }),
    db,
  );
  // A go-live review needs a real model, so practice answers leave it waiting.
  expect(await engine.handlers()).not.toHaveProperty(GO_LIVE_REVIEW);
  const before = await real.handlers();

  await flip(true);
  expect(await engine.handlers()).toHaveProperty(GO_LIVE_REVIEW);
  expect(await engine.hasModel()).toBe(true);
  // With no token there's nothing to run on, and the key stays out of it.
  expect(await keyOnly.hasModel()).toBe(false);
  // A real install doesn't look at the switch.
  expect(await real.handlers()).toBe(before);

  await flip(false);
  expect(await engine.handlers()).not.toHaveProperty(GO_LIVE_REVIEW);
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
  // It answers from what it looked up.
  await vi.waitFor(async () => {
    const { text } = await call("p-alex", "GET", `/desk/conversations/${asked.body.id}`);
    expect(text).toContain("AML alerts, second try: ");
  }, 15_000);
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
  // Home doesn't say the standards were checked when no AI model read it.
  expect((await call("p-alex", "GET", "/home")).text).toContain('"builtIn":true');
  const signed = await call("p-alex", "POST", `/decisions/${decision}/decide`, {
    result: "approve",
    reasons: "Both are settled. The calls every minute can wait.",
  });
  expect(signed.status).toBe(200);

  // The team sees it, and so does the lead reviewer. An admin can open neither the design nor the record.
  expect((await call("p-tom", "GET", `/designs/${id}`)).text).toContain("signed");
  const record = await call("p-grace", "GET", `/decisions/${decision}`);
  expect(record.text).toContain(SAYS);
  expect(record.text).toContain(PRACTICE);
  expect((await call("p-jordan", "GET", `/designs/${id}`)).status).toBe(403);
  expect((await call("p-jordan", "GET", `/decisions/${decision}`)).status).toBe(403);
  const { rows } = await db.query("SELECT 1 FROM model_usage");
  expect(rows).toEqual([]);
});
