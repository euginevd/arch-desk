import { z } from "zod";
import { conversation, MESSAGE_LENGTH } from "./conversation.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { spend } from "./limits.ts";
import { inbox } from "./messages.ts";
import { check, json, type On, opensDesign, param, type WorkContext, Words } from "./work.ts";

// Messages: a project team's inbox, and what it and the architects write to each other on a design.

const NewMessageSchema = z.strictObject({
  words: Words(MESSAGE_LENGTH),
  /** The finding it's about. */
  about: z.strictObject({ review: z.uuid(), finding: Words(20) }).optional(),
});
const ReadSchema = z.strictObject({ upTo: z.uuid() });
/** The inbox shows 50, so there's never a reason to name more. */
const ReadInboxSchema = z.strictObject({ ids: z.array(Words(200)).max(100) });

export function conversationRoutes(on: On, { db }: { db: Db }) {
  const store = designs(db);
  const talk = conversation(db);
  const box = inbox(db);

  on("GET", "/messages", "messages.read", async (c) => c.json(await box.list(c.get("worker"))));
  on("GET", "/messages/unread", "messages.read", async (c) =>
    c.json({ unread: (await box.list(c.get("worker"))).filter((each) => each.unread).length }),
  );
  on("POST", "/messages/read", "messages.read", async (c) => {
    const { ids } = check(ReadInboxSchema, await json(c));
    await box.read(c.get("worker"), ids);
    return c.body(null, 204);
  });

  /** The design in the address, or null when it isn't theirs to open. */
  const opened = async (c: WorkContext) => {
    const id = param(c, "id");
    return (await opensDesign(store, c.get("worker"), id)) ? id : null;
  };
  const noDesign = (c: WorkContext) => c.json({ error: "No such design." }, 404);

  on("GET", "/designs/:id/messages", "conversation.read", async (c) => {
    const design = await opened(c);
    return design ? c.json(await talk.list(c.get("worker"), design)) : noDesign(c);
  });
  on("POST", "/designs/:id/messages", "conversation.write", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    const { words, about } = check(NewMessageSchema, await json(c));
    await spend(db, "messages", c.get("worker").id);
    return c.json(await talk.write(c.get("worker"), design, { words, about: about ?? null }), 201);
  });
  on("POST", "/designs/:id/messages/read", "conversation.read", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    await talk.read(c.get("worker"), design, check(ReadSchema, await json(c)).upTo);
    return c.body(null, 204);
  });
}
