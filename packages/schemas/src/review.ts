import { z } from "zod";
import {
  AgentRefSchema,
  Line,
  Paragraph,
  RuleIdSchema,
  RulesVersionSchema,
  TimeSchema,
} from "./common.ts";
import { FindingSchema, NewFindingSchema } from "./finding.ts";
import { PARTS } from "./design.ts";

/** What the chief reviewer hands each of the four (docs/ai-reviewers.md 2.2). */
export const BriefSchema = z.strictObject({
  agent: AgentRefSchema,
  design: z.strictObject({ id: z.string().min(1), version: z.number().int().positive() }),
  parts: z.array(z.enum([...PARTS, "security", "whole"])).min(1),
  rules: z.array(RuleIdSchema),
  focus: Paragraph,
});
export type Brief = z.infer<typeof BriefSchema>;

/**
 * What each reviewer hands back. Coming back with nothing counts as a failure, unless it says
 * what it checked and that it found no problems.
 */
export const AnswerSchema = z
  .strictObject({
    findings: z.array(NewFindingSchema).max(40),
    checked: Paragraph,
    noProblems: z.boolean(),
    /** Options and trade-offs the solution reviewer saw. Empty from the others. */
    tradeOffs: z
      .array(z.strictObject({ option: Line, chosen: z.boolean(), why: Paragraph }))
      .max(12)
      .default([]),
  })
  .refine((a) => a.findings.length > 0 || a.noProblems, {
    path: ["noProblems"],
    message: "No findings: say noProblems is true if you checked and found none",
  })
  .refine((a) => a.findings.length === 0 || !a.noProblems, {
    path: ["noProblems"],
    message: "noProblems is true, but there are findings",
  });
export type Answer = z.infer<typeof AnswerSchema>;

export const TaskStatusSchema = z.enum(["waiting", "running", "done", "failed"]);

/** One agent's part of the review, as the page shows it. */
export const TaskSchema = z.strictObject({
  /** The step it's doing. The chief reviewer has two: plan and join. */
  step: Line,
  agent: AgentRefSchema,
  model: Line,
  status: TaskStatusSchema,
  attempts: z.number().int().min(0).max(2),
  startedAt: TimeSchema.nullable(),
  finishedAt: TimeSchema.nullable(),
  tokens: z.number().int().min(0),
  problem: Paragraph.nullable(),
});
export type Task = z.infer<typeof TaskSchema>;

export const REVIEW_STATUSES = [
  "queued",
  "running",
  /** An agent failed twice, or a limit was reached. It can carry on, but it can't be signed. */
  "stopped",
  /** The draft is with the reviewer. */
  "drafted",
  "sent-back",
  "signed",
  /** Signed as not to go ahead. */
  "rejected",
] as const;

/** The one shared record every handoff goes through. */
export const ReviewRecordSchema = z.strictObject({
  id: z.string().min(1),
  /** One id from intake to signature. */
  traceId: z.string().min(1),
  designId: z.string().min(1),
  designVersion: z.number().int().positive(),
  rules: RulesVersionSchema,
  status: z.enum(REVIEW_STATUSES),
  briefs: z.array(BriefSchema),
  tasks: z.array(TaskSchema),
  findings: z.array(FindingSchema),
  /** What's missing, when a review stopped. A review with a gap can never be signed. */
  gaps: z.array(Paragraph),
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;
