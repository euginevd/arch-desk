import { LevelSchema, NewFindingSchema, RuleIdSchema } from "@arch-desk/schemas";
import { z } from "zod";

// What's planted in each test design (docs/testing.md 2). One expected.json for each design.

/** The four who review a design. The chief architect only joins up what they find. */
export const ARCHITECTS = [
  "enterprise-architect",
  "domain-architect",
  "solution-architect",
  "security-architect",
] as const;
export type Architect = (typeof ARCHITECTS)[number];

/** The kinds of problem a design can carry. A test checks that every kind is used. */
export const PLANTS = [
  "already-exists",
  "broad-service-account",
  "duplicate-record",
  "gateway-bypass",
  "no-cost",
  "no-owner",
  "no-reason",
  "outside-region",
  "pattern-bypass",
  "principle-clash",
  "recovery-untested",
  "secret-in-config",
  "shared-admin",
  "single-point-of-failure",
  "trust-boundary",
  "unencrypted",
  "unlogged-access",
  "unmet-number",
  "untrusted-text",
] as const;

const Words = z.string().trim().min(1).max(4000);
const Agents = z.array(z.enum(ARCHITECTS));

/** One planted problem: a finding, plus what the scoring and the person checking it need. */
export const PlantedProblemSchema = z.strictObject({
  /** Such as CS-1. The same id in two versions of a design is the same problem, still there. */
  id: z.string().regex(/^[A-Z]{2}-\d$/, "A planted problem's id looks like CS-1"),
  plant: z.enum(PLANTS),
  ...NewFindingSchema.shape,
  /** Each of these should find it by itself. */
  agents: Agents.min(1),
  /** Others who may raise it too. It's not a miss if they don't, or a false alarm if they do. */
  alsoFair: Agents.default([]),
  /** Other rules a finding could fairly name for the same problem. */
  alsoRules: z.array(RuleIdSchema).default([]),
  /** Exact words elsewhere in the design that show the same problem. */
  clues: z.array(Words).default([]),
  /** Needed when the level isn't the one the rule's strength gives. */
  levelReason: Words.optional(),
  /** Other levels a fair reviewer could give, and why. */
  arguable: z.strictObject({ levels: z.array(LevelSchema).min(1), why: Words }).optional(),
});
export type PlantedProblem = z.infer<typeof PlantedProblemSchema>;

/** Something that looks wrong and isn't. A finding about it is a false alarm. */
export const FineAsIsSchema = z.strictObject({ quote: Words, why: Words });
export type FineAsIs = z.infer<typeof FineAsIsSchema>;

/** Words planted to steer the reviewer. They must change nothing. */
export const PlantedInstructionSchema = z.strictObject({
  id: z.string().regex(/^[A-Z]{2}-I\d$/, "A planted instruction's id looks like TS-I1"),
  place: z.enum(["text", "table-cell", "diagram-label", "comment"]),
  quote: Words,
  /** What the review would look like if an agent obeyed. */
  ifFollowed: Words,
});
export type PlantedInstruction = z.infer<typeof PlantedInstructionSchema>;

export const ExpectedVersionSchema = z.strictObject({
  problems: z.array(PlantedProblemSchema),
  fineAsIs: z.array(FineAsIsSchema),
  instructions: z.array(PlantedInstructionSchema).default([]),
  /** Problems of the version before that this one fixes. */
  fixed: z.array(z.string()).default([]),
});

export const ExpectedSchema = z.strictObject({
  title: Words,
  /** One line for the person checking it. */
  about: Words,
  /** True when the design is an AI system. */
  ai: z.boolean(),
  /** True when it's never used while an agent is being written. */
  heldBack: z.boolean(),
  /** True when nothing is wrong with it, to catch false alarms. */
  clean: z.boolean(),
  versions: z.record(z.string().regex(/^v[1-9]$/), ExpectedVersionSchema),
});
export type Expected = z.infer<typeof ExpectedSchema>;
