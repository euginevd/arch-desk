import { z } from "zod";
import {
  DateSchema,
  Line,
  Paragraph,
  PersonRefSchema,
  RuleIdSchema,
  TimeSchema,
} from "./common.ts";

/** A finding a named architect accepts until a set date. Extending one makes a new record. */
export const ExceptionSchema = z
  .strictObject({
    id: z.string().min(1),
    designId: z.string().min(1),
    findingId: z.string().min(1),
    rule: RuleIdSchema,
    title: Line,
    reason: Paragraph,
    acceptedBy: PersonRefSchema,
    acceptedAt: TimeSchema,
    endsOn: DateSchema,
    /** The exception this one extends, if it does. */
    extends: z.string().nullable(),
  })
  .refine((e) => e.endsOn > e.acceptedAt.slice(0, 10), {
    path: ["endsOn"],
    message: "An exception ends after the day it's accepted",
  });
export type Exception = z.infer<typeof ExceptionSchema>;
