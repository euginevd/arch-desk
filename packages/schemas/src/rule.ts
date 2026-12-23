import { z } from "zod";
import { Line, Paragraph, RuleIdSchema } from "./common.ts";

export const RULE_TYPES = ["principle", "standard", "pattern"] as const;
export type RuleType = (typeof RULE_TYPES)[number];

/** The folder each type lives in, at the top of the rules repo. */
export const RULE_FOLDERS: Record<RuleType, string> = {
  principle: "principles",
  standard: "standards",
  pattern: "patterns",
};

/** One rule, as its file says it (docs/architecture.md 5.1). */
export const RuleSchema = z.strictObject({
  id: RuleIdSchema,
  name: Line,
  owner: Line,
  type: z.enum(RULE_TYPES),
  strength: z.enum(["must", "should"]),
  text: Paragraph,
  why: Paragraph,
  passes: Paragraph,
  fails: Paragraph,
  /** What it means for a project. Principles have one. */
  forProject: Paragraph.nullable(),
  /** The file in Git, such as standards/STD-001-customer-data.md. */
  path: z.string().min(1),
});
export type Rule = z.infer<typeof RuleSchema>;
