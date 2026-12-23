import { z } from "zod";
import { AROUND_LENGTH, comments, QUOTE_LENGTH } from "./comments.ts";
import { MESSAGE_LENGTH } from "./conversation.ts";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { spend } from "./limits.ts";
import { check, json, type On, opensDesign, param, type WorkContext, Words } from "./work.ts";

// Comments on exact words in a design. Whoever may open the design can read them and answer.

const VersionNumber = z.coerce.number().int().min(1).max(999_999);
const NewCommentSchema = z.strictObject({
  version: VersionNumber,
  section: Words(20),
  quote: Words(QUOTE_LENGTH).nullable(),
  before: z.string().max(AROUND_LENGTH).default(""),
  after: z.string().max(AROUND_LENGTH).default(""),
  words: Words(MESSAGE_LENGTH),
});
const ReplySchema = z.strictObject({ words: Words(MESSAGE_LENGTH) });
const ResolvedSchema = z.strictObject({ resolved: z.boolean() });
const ReadSchema = z.strictObject({ upTo: z.uuid() });

export function commentRoutes(on: On, { db }: { db: Db }) {
  const store = designs(db);
  const talk = comments(db);

  /** The design in the address, or null when it isn't theirs to open. */
  const opened = async (c: WorkContext) => {
    const id = param(c, "id");
    return (await opensDesign(store, c.get("worker"), id)) ? id : null;
  };
  const noDesign = (c: WorkContext) => c.json({ error: "No such design." }, 404);
  /** The comment in the address. One that isn't an id gets the same answer as one that isn't there. */
  const commentAt = (c: WorkContext) => z.uuid().safeParse(param(c, "comment")).data ?? null;
  const noComment = (c: WorkContext) => c.json({ error: "No such comment." }, 404);

  on("GET", "/designs/:id/comments", "conversation.read", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    const asked = c.req.query("version");
    const version = asked === undefined ? undefined : check(VersionNumber, asked);
    const list = await talk.list(c.get("worker"), design, version);
    return list ? c.json(list) : noDesign(c);
  });

  on("POST", "/designs/:id/comments", "conversation.write", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    const comment = check(NewCommentSchema, await json(c));
    await spend(db, "messages", c.get("worker").id);
    return c.json({ id: await talk.start(c.get("worker"), design, comment) }, 201);
  });

  on("POST", "/designs/:id/comments/read", "conversation.read", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    await talk.read(c.get("worker"), design, check(ReadSchema, await json(c)).upTo);
    return c.body(null, 204);
  });

  on("POST", "/designs/:id/comments/:comment/replies", "conversation.write", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    const comment = commentAt(c);
    if (!comment) return noComment(c);
    const { words } = check(ReplySchema, await json(c));
    await spend(db, "messages", c.get("worker").id);
    return c.json({ id: await talk.reply(c.get("worker"), design, comment, words) }, 201);
  });

  on("PUT", "/designs/:id/comments/:comment/resolved", "conversation.write", async (c) => {
    const design = await opened(c);
    if (!design) return noDesign(c);
    const comment = commentAt(c);
    if (!comment) return noComment(c);
    const { resolved } = check(ResolvedSchema, await json(c));
    await talk.resolve(c.get("worker"), design, comment, resolved);
    return c.body(null, 204);
  });
}
