import { z } from "zod";

/** The two in AI testing. Signed records keep their first names. */
const CALLED: Partial<Record<string, string>> = {
  "lead-analyst": "drafter",
  "test-analyst": "tester",
};

/**
 * An agent as people say it: "security reviewer" for security-architect@1.2.0. Its own name stays as
 * it is in every record, and the pages call an AI one a reviewer too.
 */
export const agentWords = (ref: string): string => {
  const name = ref.split("@")[0] ?? ref;
  return CALLED[name] ?? name.replace(/-architect$/, "-reviewer").replaceAll("-", " ");
};

/** An agent and its version, such as security-architect@1.2.0. */
export const AgentRefSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9-]*@\d+\.\d+\.\d+$/,
    "Name the agent with its version, like security-architect@1.2.0",
  );

/** A rule's id, such as STD-001. It never changes and is never used twice. */
export const RuleIdSchema = z
  .string()
  .regex(/^[A-Z]{2,5}-\d{3,4}$/, "A rule's id looks like STD-001");

export const DateSchema = z.iso.date();
export const TimeSchema = z.iso.datetime({ offset: true });

const text = (max: number) => z.string().trim().min(1).max(max);
export const Line = text(300);
export const Paragraph = text(4000);

/** A person who did something, by id and by the name they had when they did it. */
export const PersonRefSchema = z.strictObject({ id: z.string().min(1), name: Line });

/** High holds up a signature, medium needs a condition, low is advice (docs/ai-reviewers.md 4.1). */
export const LEVELS = ["high", "medium", "low"] as const;
export const LevelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof LevelSchema>;

/** The higher of two levels. When two reviewers differ, the higher one stands. */
export const higher = (a: Level, b: Level): Level =>
  LEVELS.indexOf(a) <= LEVELS.indexOf(b) ? a : b;

/** What has to be done, who owns it and by when. */
export const ConditionSchema = z.strictObject({
  text: Paragraph,
  owner: Line,
  dueOn: DateSchema,
});
export type Condition = z.infer<typeof ConditionSchema>;

/** Who signed and when. Only the server writes one, from the signed-in person. */
export const SignatureSchema = z.strictObject({
  by: PersonRefSchema,
  at: TimeSchema,
  reasons: Paragraph,
});
export type Signature = z.infer<typeof SignatureSchema>;

/**
 * Draft until a reviewer decides. A signed record can only become superseded. "rejected" is
 * signed too, but the design isn't to go ahead, so nothing takes it for an approval.
 */
export const RECORD_STATUSES = ["draft", "sent-back", "signed", "superseded", "rejected"] as const;
export const RecordStatusSchema = z.enum(RECORD_STATUSES);
export type RecordStatus = z.infer<typeof RecordStatusSchema>;

/** The rules a review used: where they came from and exactly which version. */
export const RulesVersionSchema = z.strictObject({
  source: Line,
  /** The published version's number, or null for a folder that has none. */
  version: z.number().int().positive().nullable(),
  /** The Git commit, or null for a folder. */
  commit: z
    .string()
    .regex(/^[0-9a-f]{40}$/)
    .nullable(),
  loadedAt: TimeSchema,
});
export type RulesVersion = z.infer<typeof RulesVersionSchema>;
