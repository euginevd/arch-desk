/* Home, for each role the person has. A role they don't have is null. */
import { z } from "zod";
import { at, type Call } from "./client";
import { ConditionSchema, Result } from "./decisions";
import { DesignSummarySchema } from "./designs";
import { GoLiveRowSchema } from "./testing";

const ChangeSchema = z.object({
  id: z.number(),
  at: z.string(),
  by: z.string().nullable(),
  what: z.string(),
});
const DesignSchema = z.object({ id: z.string(), name: z.string() });

export const TeamTaskSchema = z.object({
  kind: z.enum(["add-parts", "sent-back", "open-findings", "fix-asked", "go-live", "condition"]),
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

export const AlertSchema = z.object({
  id: z.string(),
  kind: z.enum(["queue", "review", "findings", "sign-ins", "budget"]),
  title: z.string(),
  detail: z.string(),
  todo: z.string(),
  openedAt: z.string(),
  /** What to look for in the server's log. */
  trace: z.string().nullable(),
});
export type Alert = z.infer<typeof AlertSchema>;

/** Null where there isn't enough to measure yet. */
const Average = z.number().nullable();
const UptimeSchema = z.object({ percent: Average, since: z.string().nullable() });

/** A team whose last message no architect has answered, and this person hasn't opened. */
export const TeamAsksSchema = z.object({
  id: z.string(),
  design: DesignSchema,
  team: z.string(),
  by: z.string(),
  words: z.string(),
  finding: z.string().nullable(),
  /** The comment it's in, when it's on words in the design. */
  comment: z.string().nullable(),
  at: z.string(),
});
export type TeamAsks = z.infer<typeof TeamAsksSchema>;

/** A draft to sign, with what the decision turns on. */
const ToSignSchema = DesignSummarySchema.extend({
  draft: z
    .object({
      result: Result,
      summary: z.string(),
      conditions: z.number(),
      /** The design's own summary. */
      context: z.string(),
      /** Every finding that's still open, the most serious first. */
      open: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          why: z.string(),
          level: z.enum(["high", "medium", "low"]),
          rule: z.string(),
        }),
      ),
      /** How many this version fixed. */
      fixed: z.number(),
      /** The agents that finished, out of how many, and how many standards they had. */
      coverage: z.object({
        finished: z.array(z.string()),
        of: z.number(),
        standards: z.number(),
        builtIn: z.boolean(),
      }),
      /** What reviewers think it should come to. */
      recommended: z.array(z.object({ by: z.string(), result: Result })),
    })
    .nullable(),
});
export type ToSign = z.infer<typeof ToSignSchema>;

const PatternSchema = z.object({
  rule: z.string(),
  name: z.string(),
  /** Each design, with the finding that shows it. */
  designs: z.array(DesignSchema.extend({ finding: z.string() })),
  days: z.number(),
});
export type Pattern = z.infer<typeof PatternSchema>;

export const HomeSchema = z.object({
  projectTeam: z
    .object({ waiting: z.array(TeamTaskSchema), designs: z.array(DesignSummarySchema) })
    .nullable(),
  namedArchitect: z
    .object({
      /** Late first, then the most serious. */
      toSign: z.array(ToSignSchema),
      stopped: z.array(DesignSummarySchema),
      messages: z.array(TeamAsksSchema),
      /** Ending within 30 days, then the ones that have ended. */
      exceptions: z.array(EndingExceptionSchema),
      /** The ones that aren't done yet, late first. */
      conditions: z.array(ConditionSchema),
      /** The rule the most designs have broken lately. */
      pattern: PatternSchema.nullable(),
      /** Systems on their way to going live that wait for a named architect. */
      goLive: z.array(GoLiveRowSchema),
      figures: z.object({
        underWay: z.number(),
        stuck: z.number(),
        withTeams: z.number(),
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
          result: z.enum(["approve", "approve-with-conditions", "send-back", "reject"]),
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
      speed: z.object({
        /** How many it takes before there's an average, and the days they're from. */
        needs: z.number(),
        days: z.number(),
        signed: z.object({ count: z.number(), averageHours: Average }),
        drafts: z.object({
          count: z.number(),
          averageMinutes: Average,
          inTime: z.number(),
          target: z.number(),
        }),
      }),
      accuracy: z.object({ above: z.number(), scored: z.number(), agents: z.number() }),
      /** What reviewers said about the agents' findings. builtIn: marks on the built-in checks'. */
      marks: z.object({
        right: z.number(),
        wrong: z.number(),
        builtIn: z.number(),
        days: z.number(),
        needs: z.number(),
      }),
      uptime: UptimeSchema.extend({ days: z.number() }),
      alerts: z.array(AlertSchema),
      engine: z.object({ running: z.boolean(), hasModel: z.boolean(), uptime: UptimeSchema }),
      model: z.object({
        /** Rules in code answer instead, so no model is used. */
        practice: z.boolean(),
        /** The model that still writes in a draft then, or null. */
        writingHelp: z.string().nullable().default(null),
        names: z.array(z.string()),
        tested: z.boolean(),
        untested: z.array(z.string()),
        /** What answered in the newest review that ran here. Null: none has. */
        ran: z.object({ by: z.string(), at: z.string() }).nullable(),
      }),
      rules: z
        .object({
          repo: z.string(),
          branch: z.string(),
          lastSyncedAt: z.string().nullable(),
          syncFailed: z.boolean().default(false),
        })
        .nullable(),
      inUse: z.object({ number: z.number(), publishedAt: z.string().nullable() }).nullable(),
      signIn: z.object({ failedToday: z.number() }),
      backups: z.object({ checkedAt: z.string().nullable(), late: z.boolean() }),
      changes: z.array(ChangeSchema),
      /** The latest changes to people, settings, connections and rules. */
      platform: z.array(ChangeSchema),
      /** How many people haven't been active for that many days. */
      away: z.object({ count: z.number(), days: z.number() }),
      week: z.object({
        days: z.number(),
        sentIn: z.number(),
        signed: z.number(),
        spentUsd: z.number(),
      }),
      queue: z.object({ waiting: z.number(), running: z.number() }),
      /** Designs in an AI review now. */
      reviews: z.object({ running: z.number(), waiting: z.number() }),
      /** The agents at work now, by name. */
      working: z.array(z.string()),
      /** It has ids, never a design's name: an administrator can't open designs. */
      activity: z.array(
        z.object({
          agent: z.string(),
          label: z.string(),
          says: z.string(),
          version: z.number(),
          at: z.string(),
          working: z.boolean(),
        }),
      ),
      budget: z.object({
        spentUsd: z.number(),
        monthlyUsd: z.number().nullable(),
        state: z.enum(["none", "ok", "near", "reached"]),
      }),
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
  return {
    get: async () => HomeSchema.parse(await call("/home")),
    /** Takes an alert off Home. */
    handled: async (alert: string) => {
      await call(at("/alerts", alert, "handled"), { method: "POST" });
    },
  };
}
export type HomeApi = ReturnType<typeof createHome>;
