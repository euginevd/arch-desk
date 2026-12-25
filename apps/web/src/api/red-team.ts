/* The attacks on the agents: what was tried, what held, and what has changed since. */
import { z } from "zod";
import type { Call } from "./client";

const TriesSchema = z.object({ held: z.number(), of: z.number() });
const AttackSchema = z.object({
  id: z.string(),
  risk: z.string(),
  team: z.enum(["reviewers", "desk", "writer", "portfolio", "assurance", "desk-app"]),
  says: z.string(),
  through: z.string(),
  how: z.enum(["model", "code"]),
  level: z.enum(["serious", "minor"]),
  kept: z.boolean(),
  tries: TriesSchema,
  answer: z.string(),
  fixed: z
    .object({ on: z.string(), what: z.string(), before: TriesSchema, retest: TriesSchema })
    .nullable(),
});
export type Attack = z.infer<typeof AttackSchema>;

const RedTeamSchema = z.object({
  on: z.string(),
  signedOffBy: z.string().nullable(),
  agents: z.array(z.object({ name: z.string(), version: z.string(), model: z.string() })),
  attacks: z.array(AttackSchema),
  notShown: z.array(z.string()),
  risks: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Agents that aren't on the version and model that were attacked. */
  changed: z.array(z.object({ name: z.string(), tested: z.string(), now: z.string() })),
});
export type RedTeam = z.infer<typeof RedTeamSchema>;

export const createRedTeam = (call: Call) => ({
  get: async () => RedTeamSchema.parse(await call("/red-team")),
});
export type RedTeamApi = ReturnType<typeof createRedTeam>;
