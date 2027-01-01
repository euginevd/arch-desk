/* Software Factory: what the agents build from a signed design, and who lets it out. */
import { z } from "zod";
import { at, type Call } from "./client";

const LevelSchema = z.enum(["high", "medium", "low"]);
const GateSchema = z.object({
  gate: z.enum([
    "code",
    "secrets",
    "dependencies",
    "infrastructure",
    "instructions",
    "tests",
    "review",
  ]),
  passed: z.boolean(),
  findings: z.array(
    z.object({ level: LevelSchema, title: z.string(), where: z.string(), detail: z.string() }),
  ),
  problem: z.string().nullable(),
  covered: z.string(),
});
export type FactoryGate = z.infer<typeof GateSchema>;
const TrySchema = z.object({
  commit: z.string(),
  passed: z.boolean(),
  at: z.string(),
  gates: z.array(GateSchema),
  notes: z.array(z.object({ by: z.string(), text: z.string() })),
  diff: z.string(),
});
export type FactoryTry = z.infer<typeof TrySchema>;
const IssueSchema = z.object({
  n: z.number(),
  title: z.string(),
  does: z.string(),
  musts: z.array(z.number()),
  status: z.enum(["todo", "look", "passed", "merged"]),
  readBy: z.string().nullable(),
  why: z.string().nullable(),
  said: z.string().nullable(),
  tries: z.array(TrySchema),
});
export type FactoryIssue = z.infer<typeof IssueSchema>;
const StatusSchema = z.enum([
  "working",
  "look",
  "approval",
  "stuck",
  "held",
  "released",
  "stopped",
]);
export type FactoryStatus = z.infer<typeof StatusSchema>;
const HoldSchema = z.object({ by: z.string(), at: z.string(), why: z.string() }).nullable();
export type FactoryHold = z.infer<typeof HoldSchema>;
const BuildSchema = z.object({
  id: z.string(),
  request: z.string(),
  status: StatusSchema,
  problem: z.string().nullable(),
  design: z.object({ id: z.string(), name: z.string(), decision: z.string() }),
  startedBy: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  plan: z.string().nullable(),
  musts: z.array(z.object({ n: z.number(), text: z.string(), shown: z.boolean() })),
  issues: z.array(IssueSchema),
  release: z.object({
    tries: z.array(TrySchema),
    commit: z.string().nullable(),
    missing: z.array(z.string()),
    approved: z.object({ by: z.string(), at: z.string() }).nullable(),
  }),
  hold: HoldSchema,
  can: z.object({ stop: z.boolean(), again: z.boolean(), approve: z.boolean() }),
});
export type FactoryBuild = z.infer<typeof BuildSchema>;
const ForRequestSchema = z.object({ build: BuildSchema.nullable(), whyNot: z.string().nullable() });
const ListSchema = z.object({
  hold: HoldSchema,
  lifts: z.boolean(),
  builds: z.array(
    z.object({
      id: z.string(),
      request: z.string(),
      status: StatusSchema,
      design: z.string(),
      startedBy: z.string(),
      startedAt: z.string(),
      mine: z.boolean(),
    }),
  ),
});
export type FactoryList = z.infer<typeof ListSchema>;

export const evidenceUrl = (id: string, part?: "sbom") =>
  `/api/work${at("/factory/builds", id, "evidence")}${part ? `?part=${part}` : ""}`;

export function createFactory(call: Call) {
  const post = async (path: string, json: object = {}) => call(path, { method: "POST", json });
  return {
    forRequest: async (request: string) =>
      ForRequestSchema.parse(await call(at("/factory/requests", request))),
    start: async (request: string) =>
      ForRequestSchema.parse(await post(at("/factory/requests", request))),
    list: async () => ListSchema.parse(await call("/factory/builds")),
    open: async (id: string) => BuildSchema.parse(await call(at("/factory/builds", id))),
    stop: async (id: string) => BuildSchema.parse(await post(at("/factory/builds", id, "stop"))),
    again: async (id: string) => BuildSchema.parse(await post(at("/factory/builds", id, "again"))),
    approve: async (id: string, commit: string) =>
      BuildSchema.parse(await post(at("/factory/builds", id, "approve"), { commit })),
    sendBack: async (id: string, commit: string, said: string) =>
      BuildSchema.parse(await post(at("/factory/builds", id, "send-back"), { commit, said })),
    stopAll: async (why: string) => ListSchema.parse(await post("/factory/stop-all", { why })),
    lift: async () => ListSchema.parse(await post("/factory/lift")),
  };
}
export type FactoryApi = ReturnType<typeof createFactory>;
