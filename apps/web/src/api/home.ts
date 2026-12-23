/* Home, for each role the person has. A role they don't have is null. */
import { z } from "zod";
import type { Call } from "./client";
import { DesignSummarySchema } from "./designs";

const DesignSchema = z.object({ id: z.string(), name: z.string() });

export const TeamTaskSchema = z.object({
  kind: z.enum(["add-parts", "sent-back", "open-findings", "fix-asked"]),
  design: DesignSchema,
  title: z.string(),
  detail: z.string(),
  from: z.string(),
  since: z.string(),
  days: z.number(),
});
export type TeamTask = z.infer<typeof TeamTaskSchema>;

export const EndingExceptionSchema = z.object({
  id: z.string(),
  designId: z.string(),
  designName: z.string(),
  title: z.string(),
  rule: z.string(),
  endsOn: z.string(),
  state: z.enum(["current", "ending", "ended", "closed"]),
  /** Below zero once it has ended. */
  daysLeft: z.number(),
  fixAsked: z.object({ by: z.string() }).nullable(),
});
export type EndingException = z.infer<typeof EndingExceptionSchema>;

export const HomeSchema = z.object({
  projectTeam: z
    .object({ waiting: z.array(TeamTaskSchema), designs: z.array(DesignSummarySchema) })
    .nullable(),
  namedArchitect: z
    .object({
      toSign: z.array(DesignSummarySchema),
      /** Ending within 30 days, then the ones that have ended. */
      exceptions: z.array(EndingExceptionSchema),
      figures: z.object({
        underWay: z.number(),
        stuck: z.number(),
        exceptionsEnding: z.number(),
        signedThisMonth: z.number(),
      }),
    })
    .nullable(),
  rulesOwner: z
    .object({
      waiting: z.array(
        z.object({
          number: z.number(),
          repo: z.string(),
          status: z.string(),
          ruleCount: z.number(),
          problems: z.array(z.string()),
          loadedBy: z.string(),
          loadedAt: z.string(),
        }),
      ),
    })
    .nullable(),
  riskAudit: z
    .object({
      newlySigned: z.array(
        z.object({
          id: z.string(),
          design: DesignSchema,
          result: z.enum(["approve", "approve-with-conditions", "send-back"]),
          signedBy: z.string(),
          signedAt: z.string(),
          projectTeam: z.string(),
        }),
      ),
    })
    .nullable(),
  administrator: z
    .object({
      people: z.number(),
      engine: z.object({ running: z.boolean(), hasModel: z.boolean() }),
      rules: z
        .object({ repo: z.string(), branch: z.string(), lastSyncedAt: z.string().nullable() })
        .nullable(),
      inUse: z.object({ number: z.number(), publishedAt: z.string().nullable() }).nullable(),
      budget: z.string().nullable(),
      changes: z.array(
        z.object({
          id: z.number(),
          at: z.string(),
          by: z.string().nullable(),
          what: z.string(),
        }),
      ),
    })
    .nullable(),
  justFinished: z.array(
    z.object({
      /** Such as "security-architect", or "intake". */
      agent: z.string(),
      label: z.string(),
      says: z.string(),
      design: DesignSchema,
      version: z.number(),
      at: z.string(),
    }),
  ),
});
export type Home = z.infer<typeof HomeSchema>;

export function createHome(call: Call) {
  return { get: async () => HomeSchema.parse(await call("/home")) };
}
export type HomeApi = ReturnType<typeof createHome>;
