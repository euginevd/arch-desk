/* Solution designs that aren't sent yet: started from files or a chat, filled in, then sent. */
import { z } from "zod";
import { at, type Call } from "./client";
import { type NewDesign, ReceivedSchema } from "./designs";

const DraftSectionSchema = z.object({
  id: z.string(),
  heading: z.string(),
  guide: z.string(),
  /** A review can't start without it. */
  needed: z.boolean(),
  state: z.enum(["in-document", "to-check", "done", "empty"]),
  text: z.string().nullable(),
  /** The person's own words Desk wrote it from. */
  from: z.string().nullable(),
  by: z.enum(["document", "desk", "person"]).nullable(),
});
export type DraftSection = z.infer<typeof DraftSectionSchema>;

const FoundSchema = z.object({
  id: z.string(),
  says: z.string(),
  /** Enough of it to find, and no more. */
  shown: z.string(),
  line: z.number(),
});
export type Found = z.infer<typeof FoundSchema>;

const DraftSchema = z.object({
  id: z.string(),
  name: z.string(),
  team: z.object({ id: z.string(), name: z.string(), architect: z.string().nullable() }),
  aiSystem: z.boolean(),
  design: z.object({ id: z.string(), name: z.string() }).nullable(),
  files: z.array(z.string()),
  pictures: z.boolean(),
  sections: z.array(DraftSectionSchema),
  found: z.array(FoundSchema),
  turns: z.array(
    z.object({
      id: z.string(),
      section: z.string().nullable(),
      said: z.string().nullable(),
      status: z.enum(["waiting", "done", "failed"]),
      wrote: z.array(z.string()),
      ask: z.string().nullable(),
      problem: z.string().nullable(),
    }),
  ),
  next: z.string().nullable(),
  also: z.array(z.object({ template: z.string(), why: z.string() })),
  asking: z.object({ open: z.boolean(), says: z.string().nullable() }),
  ready: z.boolean(),
  updatedAt: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

const DraftRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** How many sections still need the person. */
  left: z.number(),
  at: z.string(),
});
export type DraftRow = z.infer<typeof DraftRowSchema>;

/** What the person says about one section. */
export type Write =
  { text: string } | { right: true } | { again: true } | { notKnown: true } | { picture: true };

export interface StartDraft extends Partial<NewDesign> {
  files?: readonly File[] | undefined;
  /** The design it's the next version of. */
  design?: string | undefined;
  /** What they typed first. */
  said?: string | undefined;
}

const BASE = "/drafts";
/** A plain link: the browser saves the file. */
export const draftUrl = (id: string, type: "markdown" | "word") =>
  `/api/work${at(BASE, id, "document", type)}`;

export function createDrafts(call: Call) {
  const draft = async (path: string, method: "POST" | "PUT", json: unknown) =>
    DraftSchema.parse(await call(path, { method, json }));
  return {
    list: async () => z.array(DraftRowSchema).parse(await call(BASE)),
    open: async (id: string) => DraftSchema.parse(await call(at(BASE, id))),
    start: async ({ files, ...fields }: StartDraft) => {
      if (!files?.length) return draft(BASE, "POST", fields);
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) {
        if (value !== undefined) form.set(name, String(value));
      }
      for (const file of files) form.append("files", file);
      return DraftSchema.parse(await call(BASE, { method: "POST", body: form }));
    },
    details: (id: string, to: NewDesign) => draft(at(BASE, id), "PUT", to),
    write: (id: string, section: string, what: Write) =>
      draft(at(BASE, id, "sections", section), "PUT", what),
    ask: (id: string, said: string | null, section: string | null = null) =>
      draft(at(BASE, id, "ask"), "POST", { said, section }),
    settle: (id: string, ids: readonly string[], how: "remove" | "fine") =>
      draft(at(BASE, id, "found"), "POST", { ids, how }),
    send: async (id: string) =>
      ReceivedSchema.parse(await call(at(BASE, id, "send"), { method: "POST" })),
    remove: async (id: string) => {
      await call(at(BASE, id), { method: "DELETE" });
    },
  };
}
export type DraftsApi = ReturnType<typeof createDrafts>;
