// Writing help: a short note becomes a paragraph to check, and nothing is saved or made up.
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Db } from "./db.ts";
import {
  type Help,
  HELP_COULD_NOT,
  HELP_LIMIT,
  HELP_OFF,
  whereIs,
  whyNoHelp,
} from "./draft-help.ts";
import type { DraftView } from "./drafts.ts";
import { writtenSchema } from "./draft-writer.ts";
import { engineStatus } from "./jobs.ts";
import type { Loop } from "./loop.ts";
import { testDb } from "./testing.ts";
import { RULE, sampleRules } from "./testing-designs.ts";
import { engine, workApp } from "./testing-work.ts";

const SAM = "p-tom";
const NOTE = "aws sydney, 2 zones";
let db: Db;
let app: ReturnType<typeof workApp>;
let loop: Loop | null;
let asked: string[];
beforeEach(async () => {
  db = await testDb();
  app = workApp(db);
  loop = null;
  asked = [];
  await sampleRules(db, "financial-group");
});
afterEach(async () => {
  await loop?.close(0);
  await db.close();
});

async function plays(...answers: unknown[]) {
  loop = engine(
    db,
    () => ({}),
    [RULE],
    (given) => {
      asked.push(given.part("said"), given.part("document"));
      return [
        { tool: "submit", input: { answer: answers.length > 1 ? answers.shift() : answers[0] } },
      ];
    },
  );
  while (!(await engineStatus(db)).running) await new Promise((next) => setTimeout(next, 5));
}
const start = async () =>
  (await app.call<DraftView>(SAM, "POST", "/drafts", { name: "AML agents" })).body;
const help = (id: string, body: unknown, who = SAM) =>
  app.call<Help & { error?: string }>(who, "POST", `/drafts/${id}/help`, body);
const wrote = (text: string, from: string, ask: string | null = null) => ({
  sections: [{ id: "hosting", text, from }],
  ask,
});

it("writes a paragraph from a short note, and saves nothing", async () => {
  await plays(wrote("It runs on AWS in Sydney, across two zones.", NOTE, "Who runs it?"));
  const { id } = await start();
  const { status, body } = await help(id, { section: "hosting", note: NOTE });
  expect(status).toBe(200);
  expect(body).toEqual({
    text: "It runs on AWS in Sydney, across two zones.",
    from: [{ quote: NOTE, where: "Your note" }],
    ask: ["Who runs it?"],
  });
  const { body: draft } = await app.call<DraftView>(SAM, "GET", `/drafts/${id}`);
  expect(draft.sections.find((each) => each.id === "hosting")?.text).toBeFalsy();
  expect((await db.query("SELECT 1 FROM draft_helps")).rows).toEqual([]);
});

it("suggests an answer for a gap from what the design says, and where it says it", async () => {
  const said = "The agents run on the bank's own cloud account.";
  await plays(wrote("It runs on the bank's own cloud account.", said));
  const { id } = await start();
  await app.call(SAM, "PUT", `/drafts/${id}/sections/summary`, { text: said });
  const { body } = await help(id, { section: "hosting" });
  expect(asked[1]).toContain(said);
  expect(body.from).toEqual([{ quote: said, where: "Summary" }]);
});

it("turns down a number or a name nobody gave, and takes the next try", async () => {
  await plays(
    wrote("It runs on AWS in Sydney with 99.9% uptime.", NOTE),
    wrote("It runs on AWS in Sydney.", NOTE),
  );
  const { id } = await start();
  const { body } = await help(id, { section: "hosting", note: NOTE });
  expect(body.text).toBe("It runs on AWS in Sydney.");
});

it("never sends a password, or another person's draft", async () => {
  await plays(wrote("x", NOTE));
  const { id } = await start();
  const secret = await help(id, { section: "hosting", note: "password: Tr0ub4dor&3xyz" });
  expect(secret.status).toBe(400);
  expect((await help(id, { section: "hosting", note: NOTE }, "p-casey")).status).toBe(404);
  expect(asked).toEqual([]);
});

it("says so plainly when it's off, and the draft says it's off", async () => {
  app = workApp(db, null, "", { DEMO: "true", PRACTICE_ANSWERS: "true" });
  await plays(wrote("x", NOTE));
  const draft = await start();
  expect(draft.writingHelp).toBe(false);
  const { status, body } = await help(draft.id, { section: "hosting", note: NOTE });
  expect([status, body.error]).toEqual([503, HELP_OFF]);
  app = workApp(db, null, "", { DEMO: "true", PRACTICE_ANSWERS: "true", WRITING_HELP: "true" });
  const { body: on } = await app.call<DraftView>(SAM, "GET", `/drafts/${draft.id}`);
  expect(on.writingHelp).toBe(true);
});

it("tells a limit from any other failure", () => {
  const failed = (problem: string) =>
    whyNoHelp({
      ...{ ok: false, refusal: "model-failed", problem, agent: "a", model: "m", steps: 1 },
      tokens: { input: 0, output: 0, total: 0 },
    });
  expect(failed("Your credit balance is too low to access the Anthropic API.")).toBe(HELP_LIMIT);
  expect(failed("You have reached your specified API usage limits.")).toBe(HELP_LIMIT);
  expect(failed("Your Claude plan's limit is reached.")).toBe(HELP_LIMIT);
  expect(failed("Connection refused")).toBe(HELP_COULD_NOT);
});

it("takes a very short note as its own quote, and a diagram's first line as no name", () => {
  const schema = writtenSchema({ wanted: ["diagram"], words: "a to b", said: "a to b" });
  const text = "```mermaid\nflowchart LR\n  a --> b\n```";
  expect(
    schema.safeParse({ sections: [{ id: "diagram", text, from: "a to b" }], ask: null }).success,
  ).toBe(true);
  expect(whereIs("a to b", { note: "a to b", document: "", supporting: [] })).toBe("Your note");
});
