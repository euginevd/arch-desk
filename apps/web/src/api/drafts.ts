/* Solution designs that aren't sent yet: started from files or a chat, filled in, then sent. */
import { z } from "zod";
import { at, type Call } from "./client";
import { type NewDesign, ReceivedSchema } from "./designs";

/** The words something rests on, and the heading or the file they're in. */
const FromSchema = z.array(z.object({ quote: z.string(), where: z.string() }));
const HelpSchema = z.object({
  text: z.string().nullable(),
  from: FromSchema,
  ask: z.array(z.string()),
});
/** What the desk wrote for one section, to read before it goes in. */
export type Help = z.infer<typeof HelpSchema>;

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
  /** How it came out of the document that was sent. */
  was: z
    .object({ under: z.array(z.string()), moved: z.boolean(), reworded: z.boolean() })
    .nullable(),
  /** Who else on the draft had the last word on it. */
  changedBy: z.string().nullable(),
  /** Until it's accepted: what to ask, choices to tap, and what their documents say already. */
  help: z
    .object({
      question: z.string(),
      /** A line under the question, such as who may know. */
      hint: z.string().nullish(),
      /** What the empty box says, when a few words of help are better than none. */
      example: z.string().nullish(),
      choices: z.array(
        z.object({
          ask: z.string(),
          label: z.string(),
          many: z.boolean(),
          options: z.array(z.string()),
        }),
      ),
      suggested: z.object({ text: z.string(), from: FromSchema }).nullable(),
    })
    .nullable(),
});
export type DraftSection = z.infer<typeof DraftSectionSchema>;

const ChangeSchema = z.object({
  /** The words it takes the place of, or null when it only adds. */
  before: z.string().nullable(),
  after: z.string(),
  /** Other places that say the same thing. */
  also: z.array(z.object({ before: z.string(), after: z.string() })).default([]),
  under: z.string().nullable(),
});
const ToResolveSchema = z.object({
  /** Such as F-01. */
  id: z.string(),
  level: z.enum(["high", "medium", "low"]),
  title: z.string(),
  where: z.string(),
  why: z.string(),
  quote: z.string().nullable(),
  fix: z.string(),
  rule: z
    .object({
      id: z.string(),
      name: z.string(),
      text: z.string(),
      /** What meeting it looks like. */
      good: z.string(),
      /** Who to check with. */
      owner: z.string(),
    })
    .nullable(),
  /** A signed design where the same standard was put right. */
  example: z.object({ id: z.string(), name: z.string() }).nullable(),
  is: z.enum(["open", "suggested", "asked", "done", "todo", "unknown", "passed"]),
  change: ChangeSchema.nullable(),
  ask: z.string().nullable(),
  note: z.string().nullable(),
  passed: z
    .object({ to: z.string(), question: z.string(), answer: z.string().nullable() })
    .nullable(),
});
export type ToResolve = z.infer<typeof ToResolveSchema>;

const LeftSchema = z.object({
  at: z.number(),
  /** The heading it was under. */
  under: z.string().nullable(),
  /** The start of it, when it's long. */
  text: z.string(),
  why: z.string(),
  /** Nobody decided to leave it out, so it needs a look. */
  look: z.boolean(),
});
export type Left = z.infer<typeof LeftSchema>;
const OriginalSchema = z.array(z.object({ under: z.string().nullable(), text: z.string() }));
/** What they sent in, for one part of the design. */
export type Original = z.infer<typeof OriginalSchema>;

const FoundSchema = z.object({
  id: z.string(),
  says: z.string(),
  /** Enough of it to find, and no more. */
  shown: z.string(),
  /** Null when it doesn't show in the document. */
  line: z.number().nullable(),
});
export type Found = z.infer<typeof FoundSchema>;

/** One section that isn't the same in two versions. Null is a side it isn't in. */
export const SectionChangeSchema = z.object({
  heading: z.string(),
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export type SectionChange = z.infer<typeof SectionChangeSchema>;

const NamedSchema = z.object({ id: z.string(), name: z.string() });
const DraftSchema = z.object({
  id: z.string(),
  name: z.string(),
  team: z.object({ id: z.string(), name: z.string(), architect: z.string().nullable() }),
  aiSystem: z.boolean(),
  design: z.object({ id: z.string(), name: z.string() }).nullable(),
  files: z.array(z.string()),
  /** What was added to back it up. */
  supporting: z.array(z.string()).default([]),
  pictures: z.boolean(),
  sections: z.array(DraftSectionSchema),
  resolve: z.array(ToResolveSchema),
  people: z.array(NamedSchema),
  sharing: z.object({
    /** This person started it. Only they share it, submit it and delete it. */
    mine: z.boolean(),
    by: NamedSchema,
    with: z.array(NamedSchema),
    /** Who else could be added. */
    others: z.array(NamedSchema),
  }),
  /** What Desk did with the document that was sent, once it's in the template. */
  rewrite: z.object({ template: z.string().nullable(), left: z.array(LeftSchema) }).nullable(),
  /** The signed design it was started from. */
  reused: z.object({ id: z.string(), name: z.string(), version: z.number() }).nullable(),
  /** The last private check, or null when there hasn't been one. */
  check: z
    .object({
      status: z.enum(["waiting", "done", "failed"]),
      problem: z.string().nullable(),
      points: z.array(
        z.object({
          rule: z.string(),
          ruleName: z.string(),
          title: z.string(),
          quote: z.string().nullable(),
          why: z.string(),
          fix: z.string(),
        }),
      ),
      /** The words have changed since. */
      stale: z.boolean(),
    })
    .nullable(),
  /** What they changed in a copy they took away, once it's back. */
  returned: z
    .object({
      from: z.number(),
      latest: z.number(),
      changes: z.array(
        SectionChangeSchema.extend({
          /** What the latest version says. */
          now: z.string().nullable(),
          /** The latest version changed it too. */
          clash: z.boolean(),
          use: z.enum(["mine", "theirs"]).nullable(),
        }),
      ),
    })
    .nullable(),
  canRewrite: z.boolean(),
  /** What was uploaded doesn't read like a design, and nobody has said that it is one yet. */
  doubt: z.boolean(),
  found: z.array(FoundSchema),
  turns: z.array(
    z.object({
      id: z.string(),
      section: z.string().nullable(),
      finding: z.string().nullable(),
      said: z.string().nullable(),
      status: z.enum(["waiting", "done", "failed"]),
      wrote: z.array(z.string()),
      ask: z.string().nullable(),
      /** What it said back, when they asked something. */
      reply: z.string().nullish(),
      problem: z.string().nullable(),
      /** It writes the whole document into the template. */
      rewrites: z.boolean(),
      progress: z.object({ done: z.number(), of: z.number() }).nullable(),
    }),
  ),
  next: z.string().nullable(),
  also: z.array(z.object({ template: z.string(), why: z.string() })),
  asking: z.object({ open: z.boolean(), says: z.string().nullable() }),
  writingHelp: z.boolean().default(false),
  ready: z.boolean(),
  updatedAt: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

const DraftRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** How many sections still need the person. */
  left: z.number(),
  /** Findings nobody has fixed yet, on one that answers a review. */
  toResolve: z.number(),
  /** The design it's the next version of, or null when it's a new one. */
  of: z.string().nullable(),
  /** Who shared it, or null when this person started it. */
  by: z.string().nullable(),
  at: z.string(),
});
export type DraftRow = z.infer<typeof DraftRowSchema>;

/** What the person says about one section. */
export type Write =
  | { text: string; from?: string; by?: "desk"; checked?: false }
  | { right: true }
  | { again: true }
  | { notKnown: true; note?: string }
  | { picture: true };

/** What the person does about a finding. */
export type Settle =
  | { accept: string | null }
  | { undo: true }
  | { todo: true }
  | { notKnown: string | null }
  | { reopen: true };

const AskedSchema = z.object({
  id: z.string(),
  title: z.string(),
  question: z.string(),
  by: z.string(),
  design: z.string(),
  at: z.string(),
});
/** A question someone on the team passed to this person. */
export type Asked = z.infer<typeof AskedSchema>;

export interface StartDraft extends Partial<NewDesign> {
  files?: readonly File[] | undefined;
  /** The design it's the next version of. */
  design?: string | undefined;
  /** Starts from what that design says now. */
  fromDesign?: true;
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
    start: async ({ files, ...fields }: StartDraft): Promise<Draft> => {
      if (!files?.length) return draft(BASE, "POST", fields);
      const form = new FormData();
      for (const [name, value] of Object.entries<string | boolean | undefined>(fields)) {
        if (value !== undefined) form.set(name, String(value));
      }
      for (const file of files) form.append("files", file);
      return DraftSchema.parse(await call(BASE, { method: "POST", body: form }));
    },
    support: async (id: string, files: readonly File[]) => {
      const form = new FormData();
      for (const file of files) form.append("files", file);
      return DraftSchema.parse(await call(at(BASE, id, "files"), { method: "POST", body: form }));
    },
    unsupport: async (id: string, name: string) =>
      DraftSchema.parse(await call(at(BASE, id, "files", name), { method: "DELETE" })),
    /** Writes a section from a note, or suggests one from the design. Nothing is saved. */
    help: async (id: string, section: string, note?: string) =>
      HelpSchema.parse(
        await call(at(BASE, id, "help"), { method: "POST", json: { section, note } }),
      ),
    details: (id: string, to: NewDesign) => draft(at(BASE, id), "PUT", to),
    /** `was` is what the section said on the page, so nobody writes over someone else's words. */
    write: (id: string, section: string, what: Write & { was?: string | null }) =>
      draft(at(BASE, id, "sections", section), "PUT", what),
    ask: (id: string, said: string | null, section: string | null = null) =>
      draft(at(BASE, id, "ask"), "POST", { said, section }),
    settle: (id: string, ids: readonly string[], how: "remove" | "fine") =>
      draft(at(BASE, id, "found"), "POST", { ids, how }),
    settleFinding: (id: string, finding: string, how: Settle) =>
      draft(at(BASE, id, "findings", finding), "PUT", how),
    fix: (id: string, finding: string, said: string | null) =>
      draft(at(BASE, id, "findings", finding, "fix"), "POST", { said }),
    pass: (id: string, finding: string, to: string, question: string) =>
      draft(at(BASE, id, "findings", finding, "pass"), "POST", { to, question }),
    asks: async () => z.array(AskedSchema).parse(await call("/asks")),
    answer: async (id: string, answer: string) => {
      await call(at("/asks", id), { method: "PUT", json: { answer } });
    },
    rewrite: (id: string) => draft(at(BASE, id, "rewrite"), "POST", {}),
    /** Their own words, for one section or one part that was left out. */
    original: async (id: string, of: { section: string } | { left: number }) =>
      OriginalSchema.parse(
        await call(
          "section" in of
            ? at(BASE, id, "original", of.section)
            : at(BASE, id, "left", String(of.left)),
        ),
      ),
    putBack: (id: string, left: number, section: string) =>
      draft(at(BASE, id, "left", String(left)), "PUT", { section }),
    /** What the reviewers are likely to raise, for this person alone. */
    check: (id: string) => draft(at(BASE, id, "check"), "POST", {}),
    /** Fills an empty one from a design that's been signed. */
    reuse: (id: string, design: string) => draft(at(BASE, id, "reuse"), "POST", { design }),
    choose: (id: string, heading: string, use: "mine" | "theirs") =>
      draft(at(BASE, id, "changes"), "PUT", { heading, use }),
    /** Lets someone on the team open it and work on it, or stops them. */
    share: async (id: string, person: string, on: boolean) =>
      DraftSchema.parse(
        await call(at(BASE, id, "people", person), { method: on ? "PUT" : "DELETE" }),
      ),
    /** They've said it's correct. `read` is when the draft they read was last changed. */
    send: async (id: string, read: string, follows: string | null = null) =>
      ReceivedSchema.parse(
        await call(at(BASE, id, "send"), {
          method: "POST",
          json: { correct: true, read, follows },
        }),
      ),
    remove: async (id: string) => {
      await call(at(BASE, id), { method: "DELETE" });
    },
  };
}
export type DraftsApi = ReturnType<typeof createDrafts>;
