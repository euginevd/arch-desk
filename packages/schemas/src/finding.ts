import { z } from "zod";
import {
  AgentRefSchema,
  LevelSchema,
  Line,
  Paragraph,
  PersonRefSchema,
  RuleIdSchema,
  TimeSchema,
} from "./common.ts";

/**
 * What a finding rests on. Quoted: the exact words from the design, which code looks for. Worked
 * out: how the agent got there, so the architect knows to check it first.
 */
export const EvidenceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("quoted"), quote: Paragraph }),
  z.strictObject({ kind: z.literal("worked-out"), reasoning: Paragraph }),
]);
export type Evidence = z.infer<typeof EvidenceSchema>;

/** What an architect hands over for each problem (docs/ai-reviewers.md 2.2). */
export const NewFindingSchema = z.strictObject({
  title: Line,
  /** The rule it breaks. Code checks it's in the version of the rules this review uses. */
  rule: RuleIdSchema,
  /** Where in the design, such as "Section 4.2, Case summary step". */
  where: Line,
  evidence: EvidenceSchema,
  level: LevelSchema,
  why: Paragraph,
  fix: Paragraph,
});
export type NewFinding = z.infer<typeof NewFindingSchema>;

export const FINDING_STATUSES = ["open", "fixed", "accepted"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

/** A finding in the review record. */
export const FindingSchema = NewFindingSchema.extend({
  id: z.string().min(1),
  /** Who raised it. Two or more when the chief reviewer merged the same problem. */
  raisedBy: z.array(AgentRefSchema),
  /** The person who added it, when no agent raised it. */
  addedBy: PersonRefSchema.optional(),
  /** Each architect's own words, kept when findings are merged. */
  reasons: z.array(
    z.strictObject({
      agent: AgentRefSchema,
      level: LevelSchema,
      why: Paragraph,
      evidence: EvidenceSchema,
    }),
  ),
  status: z.enum(FINDING_STATUSES),
  /** The day it was fixed, for Reporting. */
  fixedAt: TimeSchema.nullable(),
  /** The exception that covers it, once a named architect accepts it. */
  exceptionId: z.string().nullable(),
}).superRefine((f, c) => {
  if (!f.addedBy && (!f.raisedBy.length || !f.reasons.length))
    c.addIssue({ code: "custom", path: ["raisedBy"], message: "Say who raised it" });
  if (f.status === "fixed" && !f.fixedAt)
    c.addIssue({ code: "custom", path: ["fixedAt"], message: "Say when it was fixed" });
  if (f.status === "accepted" && !f.exceptionId)
    c.addIssue({
      code: "custom",
      path: ["exceptionId"],
      message: "An accepted finding needs its exception",
    });
});
export type Finding = z.infer<typeof FindingSchema>;
