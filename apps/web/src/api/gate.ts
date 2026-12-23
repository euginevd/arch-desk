/* The first gate: what it stopped, how it did against the red team, and which markings may go. */
import { z } from "zod";
import type { Call } from "./client";

const TallySchema = z.object({ sent: z.number(), stopped: z.number() });
const GateSchema = z.object({
  /** In the last 30 days. */
  stopped: z.number(),
  kept: z.number(),
  events: z.array(
    z.object({
      at: z.string(),
      by: z.string().nullable(),
      place: z.string(),
      aim: z.enum(["injection", "secret", "personal", "marking", "file"]),
      kind: z.string(),
      hidden: z.boolean(),
      outcome: z.enum(["stopped", "removed", "kept"]),
    }),
  ),
  score: z.object({
    gate: z.string(),
    byAim: z.record(z.string(), TallySchema),
    seen: TallySchema,
    held: TallySchema,
    firstTries: z.array(TallySchema),
    clean: TallySchema,
    through: z.array(z.object({ id: z.string(), aim: z.string(), says: z.string() })),
    notTested: z.array(z.string()),
  }),
});
export type Gate = z.infer<typeof GateSchema>;

export const MARKINGS = ["public", "internal", "confidential", "restricted"] as const;
const MarkingSchema = z.enum(MARKINGS);
export type Marking = z.infer<typeof MarkingSchema>;
const MarkingsSchema = z.object({
  /** The way models are reached now. */
  inUse: z.string(),
  limits: z.record(z.string(), MarkingSchema),
});
export type Markings = z.infer<typeof MarkingsSchema>;

export function createGate(call: Call) {
  return {
    get: async () => GateSchema.parse(await call("/gate")),
    markings: async () => MarkingsSchema.parse(await call("/settings/markings")),
    setMarking: async (route: string, highest: Marking) =>
      MarkingsSchema.parse(
        await call("/settings/markings", { method: "PUT", json: { route, highest } }),
      ),
  };
}
export type GateApi = ReturnType<typeof createGate>;
