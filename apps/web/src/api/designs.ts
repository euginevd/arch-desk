/* Designs: the board, and sending one in. The page one opens on has its own calls. */
import { z } from "zod";
import { type Call } from "./client";

const PartSchema = z.enum(["summary", "diagram", "data", "systems"]);

export const StatusSchema = z.object({
  key: z.enum([
    "incomplete",
    "waiting",
    "queued",
    "reviewing",
    "stopped",
    "findings",
    "decision",
    "changes",
    "signed",
<<<<<<< HEAD
    "rejected",
=======
>>>>>>> origin/main
  ]),
  says: z.string(),
});

export const DesignSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  /** `architect` is the named architect who looks after the team, when there is one. */
  team: z.object({ id: z.string(), name: z.string(), architect: z.string().nullable() }),
  aiSystem: z.boolean(),
  version: z.number(),
  submittedBy: z.object({ id: z.string(), name: z.string() }),
  submittedAt: z.string(),
  missing: z.array(PartSchema),
  /** The latest version's review, or null when intake sent it back or no rules are in use. */
  review: z
    .object({
      id: z.string(),
      status: z.enum([
        "queued",
        "running",
        "stopped",
        "drafted",
        "sent-back",
        "signed",
        "rejected",
      ]),
    })
    .nullable(),
  decision: z.object({ id: z.string(), status: z.string() }).nullable(),
  /** Where the latest version stands, in the words every page uses. */
  status: StatusSchema,
  openFindings: z.number(),
  /** Open ones the project team hasn't said it fixed. */
  toAnswer: z.number(),
  /** How many of the open ones are high or medium, once there's a draft. */
  serious: z.object({ high: z.number(), medium: z.number() }),
  column: z.enum(["intake", "architecture", "testing", "signed"]),
  who: z.object({
    turn: z.enum(["agents", "project-team", "named-architect", "rules-owner", "nobody"]),
    /** Who's working, such as "security-architect". */
    agents: z.array(z.string()),
    says: z.string(),
  }),
  since: z.string(),
  days: z.number(),
  /** Working days a named architect has left to answer. Below zero once it's late. */
  answerIn: z.number().nullable(),
  /** The day that answer is due, as 2026-12-30. */
  dueOn: z.string().nullable(),
  /** How many are accepted until a date. */
  accepted: z.number(),
  /** The AI reviewers with an open finding on it, at work on it, or that failed. */
  reviewers: z.array(z.string()),
  /** The last time anything happened to it. */
  updatedAt: z.string(),
  stuck: z.object({ kind: z.enum(["intake", "stopped", "slow"]), reason: z.string() }).nullable(),
});
export type DesignSummary = z.infer<typeof DesignSummarySchema>;

/** What the server says once a design is in. */
export const ReceivedSchema = z.object({
  id: z.string(),
  version: z.number(),
  missing: z.array(PartSchema),
  /** What to add, one line for each part that's missing. */
  add: z.array(z.string()),
  review: z.object({ id: z.string(), status: z.string() }).nullable(),
  /** Why the review hasn't started, when that isn't up to the project team. */
  waiting: z.string().nullish(),
});
export type Received = z.infer<typeof ReceivedSchema>;

/** Where the design is: files from this computer, or a repo on GitHub. */
export type DesignSource =
  { files: readonly File[] } | { repo: string; branch: string; path?: string | undefined };
export interface NewDesign {
  name: string;
  /** The project team's id. */
  team: string;
  aiSystem: boolean;
}

/** Files go as a form, and a repo as JSON. */
function body(source: DesignSource, fields: Partial<NewDesign> = {}) {
  if (!("files" in source)) return { json: { ...fields, ...source } };
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, String(value));
  for (const file of source.files) form.append("files", file);
  return { body: form };
}

const SearchSchema = z.object({
  found: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      team: z.string(),
      version: z.number(),
      hits: z.array(z.object({ section: z.string(), heading: z.string(), snippet: z.string() })),
    }),
  ),
  leftOut: z.number(),
  searched: z.number(),
  textGone: z.number(),
});
/** The designs these words are in, and where. */
export type DesignSearch = z.infer<typeof SearchSchema>;

export function createDesigns(call: Call) {
  return {
    search: async (words: string) =>
      SearchSchema.parse(await call("/designs/search", { method: "POST", json: { words } })),
    list: async () => z.array(DesignSummarySchema).parse(await call("/designs")),
    submit: async (design: NewDesign, source: DesignSource) =>
      ReceivedSchema.parse(await call("/designs", { method: "POST", ...body(source, design) })),
  };
}
export type DesignsApi = ReturnType<typeof createDesigns>;
