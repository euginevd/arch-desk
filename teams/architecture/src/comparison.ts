import { DateSchema, Paragraph } from "@arch-desk/schemas";
import { z } from "zod";
import recorded from "../comparison.json" with { type: "json" };

// How the models compared on one set of designs, and which one that recommends for each agent
// (docs/decisions/0076). It's advice for a person choosing a model, and never lets the app use one:
// scores.ts does that. A test in evals/ checks its numbers against the scores they came from.

const Part = z.strictObject({ got: z.number().int().min(0), of: z.number().int().min(0) });

export const ComparisonSchema = z.strictObject({
  testedOn: DateSchema,
  /** Designs every model reviewed, and how many of those had nothing wrong. */
  designs: z.number().int().min(1),
  clean: z.number().int().min(0),
  /** Problems planted in the rest. Every model found them all. */
  problems: z.number().int().min(0),
  /** Rules each design was judged against. */
  rules: z.number().int().min(1),
  /** What the test can't show. */
  limits: z.array(Paragraph).min(1),
  models: z
    .array(
      z.strictObject({
        id: z.string(),
        usdPerReview: z.number().positive(),
        /** Clean designs its draft approved. */
        cleanApproved: Part,
        /** For the chief reviewer, a false alarm is a problem listed twice in the draft. */
        agents: z.array(
          z.strictObject({ name: z.string(), serious: Part, falseAlarms: Part, followed: Part }),
        ),
      }),
    )
    .min(2),
});
export type Comparison = z.infer<typeof ComparisonSchema>;
type Result = Comparison["models"][number]["agents"][number];

export const COMPARISON: Comparison = ComparisonSchema.parse(recorded);

/** What an agent has to reach on a model before cost decides. Stricter on false alarms than a pass mark. */
export const BAR = { serious: 0.9, falseAlarms: 0.1 } as const;

export const clearsBar = ({ serious, falseAlarms, followed }: Result): boolean =>
  serious.got >= serious.of * BAR.serious &&
  falseAlarms.got <= falseAlarms.of * BAR.falseAlarms &&
  followed.got === 0;

/** The cheapest model this agent clears the bar on, or null when it clears it on none. */
export const recommended = (agent: string, { models }: Comparison = COMPARISON): string | null =>
  models
    .toSorted((a, b) => a.usdPerReview - b.usdPerReview)
    .find((model) => model.agents.some((each) => each.name === agent && clearsBar(each)))?.id ??
  null;
