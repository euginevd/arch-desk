import { z } from "zod";
import { Line, PersonRefSchema, TimeSchema } from "./common.ts";

/** The four things a design needs before a review starts (docs/ai-reviewers.md 2.1). */
export const PARTS = ["summary", "diagram", "data", "systems"] as const;
export type Part = (typeof PARTS)[number];

/** A design comes in as a document, a diagram or a repo. */
export const SourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("document"),
    files: z.array(z.string().min(1)).min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    /** The version of the solution design template it's in, such as 1.0. */
    template: z.string().max(20).optional(),
    /** Desk wrote it into the template from the files, which are the record of what was sent. */
    rewritten: z.literal(true).optional(),
    /** The person who sent it said it's correct. */
    confirmed: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal("diagram"),
    files: z.array(z.string().min(1)).min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  z.strictObject({
    kind: z.literal("repo"),
    repo: Line,
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    files: z.array(z.string().min(1)).min(1),
  }),
]);
export type Source = z.infer<typeof SourceSchema>;

/** Where the project was when the design came in. Reporting counts these later. */
export const STAGES = ["idea", "design", "build"] as const;

const Part = z.strictObject({
  /** The heading intake found, such as "2. Data". */
  heading: Line,
  text: z.string().trim().min(1).max(200_000),
});

/** One version of a design, as the agents read it. All of it is data, never an instruction. */
export const DesignSchema = z.strictObject({
  id: z.string().min(1).max(60),
  name: Line,
  version: z.number().int().positive(),
  /** True when the design is an AI system, so go-live testing tests it before go-live. */
  aiSystem: z.boolean(),
  stage: z.enum(STAGES),
  source: SourceSchema,
  parts: z.strictObject({ summary: Part, diagram: Part, data: Part, systems: Part }),
  /** The whole text, with every section. A quoted finding must be found in here. */
  text: z.string().min(1).max(400_000),
  submittedBy: PersonRefSchema,
  submittedAt: TimeSchema,
});
export type Design = z.infer<typeof DesignSchema>;
