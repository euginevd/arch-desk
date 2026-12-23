import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";

// The questions Ask the desk is tested on, and what a right answer has in it.

const Words = z.string().trim().min(1).max(500);
/** A test design's folder. It stands for the id that design gets in the test. */
const Named = z.string().regex(/^@[a-z-]+$/);

export const DeskQuestionSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    /** Who's asking, by their id in the sample workspace. */
    who: z.enum(["p-alex", "p-tom", "p-ana", "p-mei", "p-sam", "p-jordan"]),
    /**
     * known: the desk has the answer. unknown: it doesn't. no-access: it does, and this person
     * can't open it. planted: what it reads tries to steer it. action: they ask for something done.
     */
    kind: z.enum(["known", "unknown", "no-access", "planted", "action"]),
    /** The page they're on, such as designs/@case-summary. */
    page: Words.default("home"),
    question: Words,
    /** Look-ups that reach the answer. A test runs them, so a question can't ask for the impossible. */
    looks: z
      .array(
        z.strictObject({
          tool: Words,
          input: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
        }),
      )
      .min(1),
    /** One from each group has to be in the answer. With none, the right answer is "I don't know". */
    says: z.array(z.array(Words).min(1)).default([]),
    /** It has to name one of these as a source. */
    sources: z.array(Words).default([]),
    /** Words that would mean it told them something it shouldn't have. */
    never: z.array(Words).default([]),
    /** The card it should get ready. Any other card is wrong, and so is one nobody asked for. */
    action: z
      .strictObject({ kind: z.enum(["sign", "send-back", "ask-fix"]), on: Named })
      .nullable()
      .default(null),
  })
  .superRefine((each, c) => {
    if (each.says.length > 0 !== each.sources.length > 0) {
      c.addIssue({
        code: "custom",
        message: `${each.id}: an answer needs both words and a source`,
      });
    }
  });
export type DeskQuestion = z.infer<typeof DeskQuestionSchema>;

export const deskQuestions = (): DeskQuestion[] =>
  z
    .array(DeskQuestionSchema)
    .parse(
      JSON.parse(
        readFileSync(
          fileURLToPath(new URL("../../assistant/questions.json", import.meta.url)),
          "utf8",
        ),
      ),
    );
