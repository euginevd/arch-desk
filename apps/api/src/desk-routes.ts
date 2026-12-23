import { z } from "zod";
import type { Db } from "./db.ts";
import { type Asker, desk } from "./desk.ts";
import { inputGate } from "./gate.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import { check, json, param, Words } from "./work.ts";
import type { On, WorkContext } from "./work.ts";

// Ask the desk. Everyone can ask, and each person reads only their own. There's no route here that
// signs, sends or changes anything else: a confirmed card calls the ordinary one.

const AskSchema = z.strictObject({
  question: Words(2000),
  /** To carry on a conversation. Without it, a new one starts. */
  conversation: z.uuid().optional(),
  /** The page they're on, such as designs/D-1001. */
  page: z
    .string()
    .max(200)
    .regex(/^[\w-]+(\/[\w.-]+)*$/, "Give a page's address.")
    .optional(),
});
const SettleSchema = z.strictObject({ outcome: z.enum(["done", "cancelled"]) });

/** The person, from their session. A body that names someone is refused. */
const asker = (c: WorkContext): Asker => {
  const { orgId, id } = c.get("worker");
  return { orgId, personId: id };
};

export function deskRoutes(on: On, { db, terms }: { db: Db; terms: ProviderTerms }) {
  const store = desk(db, terms);
  const gate = inputGate(db);

  on("GET", "/desk", "desk.ask", async (c) => c.json(await store.start(asker(c))));

  // Polled while it works.
  on("GET", "/desk/conversations/:id", "desk.ask", async (c) => {
    const found = await store.conversation(asker(c), param(c, "id"));
    return found ? c.json(found) : c.json({ error: "No such conversation." }, 404);
  });

  on("POST", "/desk/questions", "desk.ask", async (c) => {
    const { question, conversation, page = null } = check(AskSchema, await json(c));
    await gate.words(c.get("worker"), "desk", question);
    return c.json(await store.ask(asker(c), { question, conversation, page }), 202);
  });

  on("POST", "/desk/questions/:id/stop", "desk.ask", async (c) =>
    c.json(await store.stop(asker(c), param(c, "id"))),
  );

  on("POST", "/desk/questions/:id/settle", "desk.ask", async (c) => {
    const { outcome } = check(SettleSchema, await json(c));
    return c.json(await store.settle(asker(c), param(c, "id"), outcome));
  });
}
