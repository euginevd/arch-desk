/* Every system in one list: its dates, the call on it and what's still open, with the capability map.
   Beside it, when each signed decision is looked at again. The shapes are the server's, from
   apps/api/src/live-systems.ts and checkups.ts. */
import { z } from "zod";
import { at, type Call } from "./client";

const DateLine = z.string().nullable();
const StateSchema = z.enum(["due", "soon", "later"]);

const LiveSystemSchema = z.object({
  code: z.string(),
  name: z.string(),
  about: z.string().nullable(),
  owner: z.string().nullable(),
  lifecycle: z.string().nullable(),
  call: z.enum(["keep", "improve", "replace", "retire"]).nullable(),
  /** The signed plan's call, or the list's own. */
  callFrom: z.enum(["plan", "list"]).nullable(),
  dates: z.object({ planned: DateLine, live: DateLine, phaseOut: DateLine, endOfLife: DateLine }),
  /** Its support has ended, or ends within a year. */
  nearEnd: z.boolean(),
  open: z.object({ threats: z.number(), exceptions: z.number(), conditions: z.number() }),
  ai: z.boolean(),
  design: z.string().nullable(),
  decision: z.object({ decisionId: z.string(), dueOn: z.string(), state: StateSchema }).nullable(),
  request: z.string().nullable(),
});
export type LiveSystem = z.infer<typeof LiveSystemSchema>;

const CapabilitySchema = z.object({
  name: z.string(),
  company: z.string().nullable(),
  current: z.string().nullable(),
  target: z.string().nullable(),
  systems: z.array(z.object({ name: z.string(), code: z.string().nullable() })),
});
export type Capability = z.infer<typeof CapabilitySchema>;

const LiveSystemsSchema = z.object({
  systems: z.array(LiveSystemSchema),
  capabilities: z.array(CapabilitySchema),
  /** The roadmap in words is in the library. */
  roadmap: z.boolean(),
  problems: z.array(z.string()),
  /** The organisation's own list of AI systems. */
  aiInventory: z.string().nullable(),
});
export type LiveSystems = z.infer<typeof LiveSystemsSchema>;

export const CheckupSchema = z.object({
  decisionId: z.string(),
  design: z.object({ id: z.string(), name: z.string() }),
  team: z.string(),
  signedBy: z.string(),
  signedAt: z.string(),
  dueOn: z.string(),
  state: StateSchema,
  last: z
    .object({ holds: z.boolean(), note: z.string(), by: z.string(), at: z.string() })
    .nullable(),
});
export type Checkup = z.infer<typeof CheckupSchema>;

export const AI_SYSTEMS_URL = "/api/work/systems/ai-inventory";

export function createSystems(call: Call) {
  return {
    list: async () => LiveSystemsSchema.parse(await call("/systems")),
    checkups: async () => z.array(CheckupSchema).parse(await call("/checkups")),
    checkAgain: async (
      decision: string,
      said: { holds: boolean; note: string; nextOn: string },
    ) => {
      await call(at("/decisions", decision, "checkup"), { method: "POST", json: said });
    },
  };
}
export type SystemsApi = ReturnType<typeof createSystems>;
