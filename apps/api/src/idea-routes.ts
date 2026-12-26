import { z } from "zod";
import type { Db } from "./db.ts";
import { ANSWERS } from "./early-check.ts";
import { inputGate } from "./gate.ts";
import { IDEA_RESULTS, ideas } from "./ideas.ts";
import { check, fresh, json, type On, param, stale, type WorkContext, Words } from "./work.ts";

// The early architecture check, from typing an idea to signing its page (docs/ideas.md). With the
// feature off, or its phase, nothing here answers.

const StartSchema = z.strictObject({ words: Words(2000) });
const AnswerSchema = z.strictObject({
  cost: z.enum(ANSWERS.cost).optional(),
  data: z.enum(ANSWERS.data).optional(),
  reliedOnBy: z.enum(ANSWERS.reliedOnBy).optional(),
});
const FinishSchema = z.strictObject({ to: z.enum(["reused", "sent"]) });
const SignSchema = z.strictObject({
  result: z.enum(IDEA_RESULTS),
  reasons: Words(2000),
  /** What the architect took out of Reuse and Rules, by id. */
  takeOut: z.array(z.string().max(400)).max(20),
  review: z.enum(["light", "full"]),
});

export function ideaRoutes(on: On, db: Db): void {
  const store = ideas(db);
  const gate = inputGate(db);
  const show = async (c: WorkContext, id: string) => {
    const idea = await store.open(c.get("worker"), id);
    return idea ? c.json(idea) : c.json({ error: "No such idea." }, 404);
  };

  on("GET", "/ideas", "ideas.read", async (c) => c.json(await store.list(c.get("worker"))));
  on("GET", "/ideas/:id", "ideas.read", (c) => show(c, param(c, "id")));

  on("POST", "/ideas", "ideas.check", async (c) => {
    const { words } = check(StartSchema, await json(c));
    await gate.words(c.get("worker"), "note", words);
    return c.json({ id: await store.start(c.get("worker"), words) }, 201);
  });

  on("PUT", "/ideas/:id/answers", "ideas.check", async (c) => {
    const id = param(c, "id");
    await store.answer(c.get("worker"), id, check(AnswerSchema, await json(c)));
    return show(c, id);
  });

  on("POST", "/ideas/:id/finish", "ideas.check", async (c) => {
    const id = param(c, "id");
    await store.finish(c.get("worker"), id, check(FinishSchema, await json(c)).to);
    return show(c, id);
  });

  on("POST", "/ideas/:id/sign", "ideas.decide", async (c) => {
    if (!fresh(c)) return stale(c);
    const id = param(c, "id");
    const by = check(SignSchema, await json(c));
    await gate.words(c.get("worker"), "note", by.reasons);
    await store.sign(c.get("worker"), id, by);
    return show(c, id);
  });
}
