/**
 * The trace: the shared contract between arch-desk (the recorder) and arcvault-site (the honeycomb hero).
 * Mirrors "The trace format" in PLAN.md. If you change one, change the other.
 *
 * This file imports only zod, so the site can use it as is.
 */
import { z } from "zod";

/** The site's method (arcvault-site src/data/services.ts). */
export const METHODS = ["assess", "fix", "prevent", "prove"] as const;

/** Review sub-steps. */
export const SUBS = [
  "scope",
  "threat-model",
  "test",
  "fix",
  "guardrail",
  "retest",
  "map-controls",
  "sign-off",
] as const;

/** Lifecycle stages: the honeycomb's columns. */
export const STAGES = [
  "scope",
  "design",
  "build",
  "test",
  "approve",
  "deploy",
  "operate",
  "retire",
] as const;

/** Teams: a small tag after the job, never the headline. */
export const TEAMS = ["white", "red", "green", "purple", "blue"] as const;

export const OUTCOMES = ["held", "broke", "fixed", "info", "blocked"] as const;

export const DECISIONS = ["go", "go-with-conditions", "no-go"] as const;

/** Which method step each sub-step belongs to (PLAN.md, "Steps (the method)"). */
export const SUB_METHOD = {
  scope: "assess",
  "threat-model": "assess",
  test: "assess",
  fix: "fix",
  guardrail: "prevent",
  retest: "prove",
  "map-controls": "prove",
  "sign-off": "prove",
} as const satisfies Record<(typeof SUBS)[number], (typeof METHODS)[number]>;

const text = z.string().trim().min(1);

export const StepSchema = z.strictObject({
  n: z.int().positive(),
  method: z.enum(METHODS),
  sub: z.enum(SUBS),
  stage: z.enum(STAGES),
  team: z.enum(TEAMS),
  /** e.g. 'mapper', 'tester', 'fixer', 'assessor', 'human' */
  agent: text,
  /** One line for the cell. */
  title: text,
  /** The tool call, as written. */
  call: text.optional(),
  /** What came back, trimmed. */
  result: z.string(),
  outcome: z.enum(OUTCOMES).optional(),
  /** e.g. 'OWASP ASI01'. Each one checked against its primary source before it is used. */
  tags: z.array(text),
  /** Link or file in the evidence pack. */
  evidence: text.optional(),
  /** Time taken, in milliseconds. */
  ms: z.number().nonnegative(),
});

export const DecisionSchema = z.strictObject({
  result: z.enum(DECISIONS),
  conditions: z.array(text),
  signedBy: text.optional(),
});

export const TraceSchema = z
  .strictObject({
    id: text,
    target: text,
    recordedAt: z.iso.datetime({ offset: true }),
    model: text,
    decision: DecisionSchema,
    steps: z.array(StepSchema).min(1),
  })
  .superRefine((trace, ctx) => {
    trace.steps.forEach((step, i) => {
      if (step.n !== i + 1) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", i, "n"],
          message: `step ${i + 1} is numbered ${step.n}; steps run 1, 2, 3 in order`,
        });
      }
      const method = SUB_METHOD[step.sub];
      if (step.method !== method) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", i, "method"],
          message: `sub-step '${step.sub}' belongs to '${method}', not '${step.method}'`,
        });
      }
    });
    const { result, conditions } = trace.decision;
    if (result === "go-with-conditions" && conditions.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["decision", "conditions"],
        message: "go with conditions needs at least one condition",
      });
    }
    if (result === "go" && conditions.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["decision", "conditions"],
        message: "a plain go has no conditions; use 'go-with-conditions'",
      });
    }
  });

export type Step = z.infer<typeof StepSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type Trace = z.infer<typeof TraceSchema>;
export type Method = Step["method"];
export type Sub = Step["sub"];
export type Stage = Step["stage"];
export type Team = Step["team"];
export type Outcome = NonNullable<Step["outcome"]>;

export type TraceCheck = { ok: true; trace: Trace } | { ok: false; errors: string[] };

/** Check unknown input (e.g. a parsed trace.json) against the schema. Never throws. */
export function parseTrace(input: unknown): TraceCheck {
  const r = TraceSchema.safeParse(input);
  if (r.success) return { ok: true, trace: r.data };
  return {
    ok: false,
    errors: r.error.issues.map(
      (issue) => `${issue.path.length ? issue.path.join(".") : "(root)"}: ${issue.message}`,
    ),
  };
}
