import { z } from "zod";
import type { Db } from "./db.ts";
import { ANSWERS, KINDS } from "./early-check.ts";
import { inputGate } from "./gate.ts";
import { REQUEST_RESULTS, requests } from "./requests.ts";
import { check, fresh, json, type On, param, stale, type WorkContext, Words } from "./work.ts";

// The early architecture check, from typing a request to its sponsor backing it (docs/requests.md). With the
// feature off, or its phase, nothing here answers.

const StartSchema = z.strictObject({ kind: z.enum(KINDS), words: Words(2000) });
const AnswerSchema = z.strictObject({
  cost: z.enum(ANSWERS.cost).optional(),
  data: z.enum(ANSWERS.data).optional(),
  reliedOnBy: z.enum(ANSWERS.reliedOnBy).optional(),
  change: z.enum(ANSWERS.change).optional(),
  vendor: z.enum(ANSWERS.vendor).optional(),
});
const SendSchema = z.strictObject({ sponsor: z.string().min(1).max(200) });
const DecideSchema = z.strictObject({ result: z.enum(REQUEST_RESULTS), reasons: Words(2000) });

export function requestRoutes(on: On, db: Db): void {
  const store = requests(db);
  const gate = inputGate(db);
  const show = async (c: WorkContext, id: string) => {
    const request = await store.open(c.get("worker"), id);
    return request ? c.json(request) : c.json({ error: "No such request." }, 404);
  };

  on("GET", "/requests", "requests.read", async (c) => c.json(await store.list(c.get("worker"))));
  on("GET", "/requests/sponsors", "requests.check", async (c) =>
    c.json(await store.sponsors(c.get("worker"))),
  );
  on("GET", "/requests/:id", "requests.read", (c) => show(c, param(c, "id")));

  on("POST", "/requests", "requests.check", async (c) => {
    const asked = check(StartSchema, await json(c));
    await gate.words(c.get("worker"), "note", asked.words);
    return c.json({ id: await store.start(c.get("worker"), asked) }, 201);
  });

  on("PUT", "/requests/:id/answers", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.answer(c.get("worker"), id, check(AnswerSchema, await json(c)));
    return show(c, id);
  });

  on("POST", "/requests/:id/send", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.send(c.get("worker"), id, check(SendSchema, await json(c)).sponsor);
    return show(c, id);
  });

  on("POST", "/requests/:id/reuse", "requests.check", async (c) => {
    const id = param(c, "id");
    await store.reuse(c.get("worker"), id);
    return show(c, id);
  });

  on("POST", "/requests/:id/decide", "requests.back", async (c) => {
    if (!fresh(c)) return stale(c);
    const id = param(c, "id");
    const by = check(DecideSchema, await json(c));
    await gate.words(c.get("worker"), "note", by.reasons);
    await store.decide(c.get("worker"), id, by);
    return show(c, id);
  });
}
