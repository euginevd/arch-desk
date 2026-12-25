import { onlyBuiltIn } from "./built-in.ts";
import type { DesignResult, Finding, Task } from "@arch-desk/schemas";
import { agentLabel, agentName, toAdd } from "./board.ts";
import { comments } from "./comments.ts";
import { conversation, type TeamAsks } from "./conversation.ts";
import type { Db } from "./db.ts";
import { type DesignSummary, designs, type ExceptionView, type Handed } from "./designs.ts";
import { type ConditionView, followUp, type Pattern, SOON_DAYS } from "./follow-up.ts";
import { register, type RegisterRow } from "./register.ts";
import { type GoLiveRow, goLivePages } from "./go-live-pages.ts";
import { can, reviews, type Worker } from "./roles.ts";
import { type AdministratorHome, administratorHome } from "./running.ts";
import { teamsSeen } from "./work.ts";
import { rules, type RulesVersionSummary } from "./rules.ts";

// Home, for each role a person has (docs/experience.md 2.1). One request, so it's one moment in
// time. A role the person doesn't have is null.

/** One thing waiting on a project team. */
export interface TeamTask {
  kind: "add-parts" | "sent-back" | "open-findings" | "fix-asked" | "go-live" | "condition";
  design: { id: string; name: string };
  /** What to do, such as "Add a diagram". */
  title: string;
  /** Why, in a sentence. */
  detail: string;
  /** Who is asking. */
  from: string;
  since: string;
  days: number;
}

/** Something an agent finished lately. */
export interface JustFinished {
  /** Such as "security-architect", or "intake" for the check before them. */
  agent: string;
  label: string;
  /** Follows the label: "finished Case summaries with 2 findings". */
  says: string;
  design: { id: string; name: string };
  version: number;
  at: string;
}

/** A draft this person can sign, with what the decision turns on. */
export interface ToSign extends DesignSummary {
  draft: {
    result: DesignResult;
    summary: string;
    conditions: number;
    /** What the design is, from its own summary. */
    context: string;
    /** Every finding that's still open, the most serious first. */
    open: { id: string; title: string; why: string; level: Finding["level"]; rule: string }[];
    /** How many the version before had, and this one fixed. */
    fixed: number;
    /** What the agents did: who finished, by name, out of how many, and how many standards they had. */
    coverage: {
      finished: string[];
      of: number;
      standards: number;
      /** No AI model answered, so only a few known problems were looked for. */
      builtIn: boolean;
    };
    /** What reviewers think it should come to. */
    recommended: { by: string; result: DesignResult }[];
  } | null;
}

export interface Home {
  projectTeam: { waiting: TeamTask[]; designs: DesignSummary[] } | null;
  namedArchitect: {
    /**
     * Drafts this person can sign, or can recommend on when they only review and haven't yet. One
     * they submitted isn't here.
     */
    toSign: ToSign[];
    /** Reviews that stopped part way. A named architect can carry each one on. */
    stopped: DesignSummary[];
    /** Teams whose last message no architect has answered, and this person hasn't opened. */
    messages: TeamAsks[];
    /** Ending within 30 days, then the ones that have ended. */
    exceptions: ExceptionView[];
    /** Late or due within two weeks, then the rest. The ones that are done aren't here. */
    conditions: ConditionView[];
    /** The rule that the most designs have broken lately, when there's more than one design. */
    pattern: Pattern | null;
    /** Systems on their way to going live that wait for a named architect. */
    goLive: GoLiveRow[];
    figures: {
      underWay: number;
      stuck: number;
      withTeams: number;
      exceptionsEnding: number;
      signedThisMonth: number;
    };
  } | null;
  /** Versions loaded from Git that are newer than the one in use. */
  rulesOwner: { waiting: RulesVersionSummary[] } | null;
  riskAudit: { newlySigned: RegisterRow[] } | null;
  administrator: AdministratorHome | null;
  /** For project teams and named architects. Empty for anyone else. */
  justFinished: JustFinished[];
}

const DAY_MS = 86_400_000;
/** How far back "just finished" looks, and how many it shows. */
const RECENT_DAYS = 14;
const RECENT = 10;
const NEWLY_SIGNED = 10;
const LEVELS: Finding["level"][] = ["high", "medium", "low"];

const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;
const since = (at: string) => ({
  since: at,
  days: Math.max(0, Math.floor((Date.now() - Date.parse(at)) / DAY_MS)),
});

/** Why a project team is asked for each thing before go-live. */
const WHY_NOW: Partial<Record<GoLiveRow["stage"]["key"], string>> = {
  connect: "The design is signed. The Assurance Team tests what you built before it goes live.",
  "make-fixes": "A reviewer approved it. The same test runs again after.",
  "new-version": "The tests showed the design itself was wrong.",
};

/** `practice` is a demo that answers with rules in code, and no AI model. */
export function home(db: Db, practice = false, writing: string | null = null) {
  const store = designs(db);

  async function justFinished(orgId: string, teamIds?: readonly string[]): Promise<JustFinished[]> {
    const [reviews, intake] = await Promise.all([
      db.query<{
        design_id: string;
        name: string;
        design_version: number;
        tasks: Task[];
        answers: Handed[];
        loaded: boolean;
      }>(
        `SELECT r.design_id, d.name, r.design_version, r.tasks, r.answers,
                EXISTS (SELECT 1 FROM loaded_reviews l WHERE l.review_id = r.id) AS loaded
           FROM design_reviews r JOIN designs d ON d.id = r.design_id
          WHERE r.org_id = $1 AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))
            AND r.updated_at > now() - $3 * interval '1 day'
          ORDER BY r.updated_at DESC LIMIT 20`,
        [orgId, teamIds ?? null, RECENT_DAYS],
      ),
      db.query<{
        design_id: string;
        name: string;
        version: number;
        missing: DesignSummary["missing"];
        submitted_at: Date;
      }>(
        `SELECT v.design_id, d.name, v.version, v.missing, v.submitted_at
           FROM design_versions v JOIN designs d ON d.id = v.design_id
          WHERE v.org_id = $1 AND ($2::text[] IS NULL OR d.team_id = ANY($2::text[]))
            AND v.missing <> '[]' AND v.submitted_at > now() - $3 * interval '1 day'
          ORDER BY v.submitted_at DESC LIMIT $4`,
        [orgId, teamIds ?? null, RECENT_DAYS, RECENT],
      ),
    ]);
    const finished = reviews.rows.flatMap((row) =>
      row.tasks.flatMap((task): JustFinished[] => {
        if (task.status !== "done" || !task.finishedAt || task.step === "plan") return [];
        const found = row.answers.find((each) => each.architect === task.step)?.found ?? 0;
        const where = row.loaded ? ", in a coding agent" : "";
        return [
          {
            agent: agentName(task.agent),
            label: agentLabel(task.agent),
            says:
              task.step === "join"
                ? `drafted the decision for ${row.name}${where}`
                : `finished ${row.name} with ${found ? count(found, "finding") : "no findings"}${where}`,
            design: { id: row.design_id, name: row.name },
            version: row.design_version,
            at: task.finishedAt,
          },
        ];
      }),
    );
    const checked = intake.rows.map((row): JustFinished => ({
      agent: "intake",
      label: "Intake check",
      says: `sent ${row.name} back: ${toAdd(row.missing).toLowerCase()}`,
      design: { id: row.design_id, name: row.name },
      version: row.version,
      at: new Date(row.submitted_at).toISOString(),
    }));
    return [...finished, ...checked]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, RECENT);
  }

  /** What a project team has to do next, newest first, so a design just sent back is on top. */
  async function teamTasks(orgId: string, own: DesignSummary[], teamIds: string[]) {
    const tasks = own.flatMap((each): TeamTask[] => {
      const design = { id: each.id, name: each.name };
      if (!each.review && each.missing.length) {
        return [
          {
            kind: "add-parts",
            design,
            title: toAdd(each.missing),
            detail: "The review can't start without it.",
            from: "Intake check",
            ...since(each.since),
          },
        ];
      }
      if (each.review?.status === "sent-back") {
        return [
          {
            kind: "sent-back",
            design,
            title: "Submit revised design",
            detail: each.openFindings
              ? `Your reviewer asked for changes. ${count(each.openFindings, "finding")} ${each.openFindings === 1 ? "is" : "are"} still open.`
              : "Your reviewer asked for changes.",
            from: "Reviewer",
            ...since(each.since),
          },
        ];
      }
      const open = each.toAnswer;
      return open
        ? [
            {
              kind: "open-findings",
              design,
              title: open === 1 ? "Address the open finding" : "Address open findings",
              detail: `${count(open, "finding")} need${open === 1 ? "s" : ""} your response. Address ${open === 1 ? "it" : "them"}, or request an exception.`,
              from: "Chief reviewer",
              ...since(each.since),
            },
          ]
        : [];
    });
    const asked = (await store.exceptions(orgId, { teamIds })).flatMap((each): TeamTask[] =>
      each.fixAsked && each.state !== "closed"
        ? [
            {
              kind: "fix-asked",
              design: { id: each.designId, name: each.designName },
              title: `Fix ${each.findingId}: ${each.title}`,
              detail:
                each.fixAsked.note ??
                (each.state === "ended"
                  ? "Its exception has ended."
                  : `Its exception ends in ${count(each.daysLeft, "day")}.`),
              from: each.fixAsked.by,
              ...since(each.fixAsked.at),
            },
          ]
        : [],
    );
    return [...tasks, ...asked].sort((a, b) => Date.parse(b.since) - Date.parse(a.since));
  }

  /**
   * Conditions of an approval that need the team's evidence, one task for each design: an architect
   * asked for more, or there's none yet and it's due within two weeks. A later one can wait.
   */
  async function conditionTasks(orgId: string, own: readonly DesignSummary[]) {
    const owed = (await followUp(db).conditions(orgId)).filter(({ evidence, state }) => {
      const last = evidence.at(-1)?.kind;
      return state !== "done" && (last ? last === "more" : state !== "later");
    });
    return own.flatMap(({ id, name }): TeamTask[] => {
      // The late ones are first, then the ones due soonest.
      const all = owed.filter((each) => each.design.id === id);
      const [first] = all;
      if (!first) return [];
      const asked = first.evidence.at(-1);
      const { daysLeft, text, dueOn, signedBy } = first;
      const due =
        daysLeft < 0
          ? `${count(-daysLeft, "day")} overdue`
          : daysLeft
            ? `Due in ${count(daysLeft, "day")}`
            : "Due today";
      return [
        {
          kind: "condition",
          design: { id, name },
          title: `Add ${asked ? "more " : ""}evidence for ${count(all.length, "condition")}`,
          detail: asked ? `${asked.by} needs more: ${asked.note}` : `${due}: ${text}`,
          from: asked?.by ?? signedBy,
          ...since(asked?.at ?? new Date(Date.parse(dueOn) - SOON_DAYS * DAY_MS).toISOString()),
        },
      ];
    });
  }

  /** What go-live is waiting for from a project team. */
  const goLiveTasks = (rows: readonly GoLiveRow[], own: readonly DesignSummary[]): TeamTask[] =>
    rows
      .filter(
        ({ stage, design }) => stage.waitingOn === "team" && own.some((d) => d.id === design.id),
      )
      .map(({ design, stage, since: at }) => ({
        kind: "go-live",
        design: { id: design.id, name: design.name },
        title: stage.says,
        detail: WHY_NOW[stage.key] ?? "",
        from: "Reviewer",
        ...since(at),
      }));

  /** Teams waiting on an architect, one row for each design: its newest message or comment. */
  async function asking(worker: Worker): Promise<TeamAsks[]> {
    const [wrote, said] = await Promise.all([
      conversation(db).waiting(worker),
      worker.features.includes("comments") ? comments(db).waiting(worker) : [],
    ]);
    const newest = new Map<string, TeamAsks>();
    for (const each of [...wrote, ...said.map((one) => ({ ...one, finding: null }))]) {
      const at = newest.get(each.design.id)?.at;
      if (!at || each.at > at) newest.set(each.design.id, each);
    }
    return [...newest.values()].sort((a, b) => a.at.localeCompare(b.at));
  }

  /** Late ones first, then the most serious, then the ones with the least time left. */
  async function toSign(orgId: string, drafted: readonly DesignSummary[]): Promise<ToSign[]> {
    const risk = ({ serious }: DesignSummary) => (serious.high ? 0 : serious.medium ? 1 : 2);
    const late = ({ answerIn }: DesignSummary) => ((answerIn ?? 0) < 0 ? 0 : 1);
    const sorted = [...drafted].sort(
      (a, b) => late(a) - late(b) || risk(a) - risk(b) || Date.parse(a.since) - Date.parse(b.since),
    );
    return Promise.all(
      sorted.map(async (each) => {
        const [found, findings, said, review, version] = await Promise.all([
          each.decision && store.decision(orgId, each.decision.id),
          each.review ? store.findings(each.review.id) : [],
          each.decision ? store.recommendations(each.decision.id) : [],
          each.review ? store.review(orgId, each.review.id) : null,
          store.version(orgId, each.id, each.version),
        ]);
        // The chief's two steps, handing out and joining, count once.
        const tasks = review?.tasks ?? [];
        const agents = [...new Set(tasks.map((task) => agentName(task.agent)))];
        const finished = agents.filter((name) =>
          tasks.every((task) => agentName(task.agent) !== name || task.status === "done"),
        );
        const standards = new Set(review?.briefs.flatMap((brief) => brief.rules));
        return {
          ...each,
          draft: found && {
            result: found.record.result,
            summary: found.record.summary,
            conditions: found.record.conditions.length,
            context: version?.parts.summary?.text ?? "",
            open: findings
              .filter((finding) => finding.status === "open")
              .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level))
              .map(({ id, title, why, level, rule }) => ({ id, title, why, level, rule })),
            fixed: findings.filter((finding) => finding.status === "fixed").length,
            coverage: {
              finished,
              of: agents.length,
              standards: standards.size,
              builtIn: onlyBuiltIn(found.record.versions.models),
            },
            recommended: said.map(({ by, result }) => ({ by, result })),
          },
        };
      }),
    );
  }

  async function architectHome(worker: Worker, all: DesignSummary[], goLive: GoLiveRow[]) {
    const { orgId } = worker;
    const after = followUp(db);
    const [exceptions, signed, own, messages, conditions, patterns] = await Promise.all([
      store.exceptions(orgId),
      db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM decision_records
          WHERE org_id = $1 AND kind = 'design' AND issued IS NOT NULL
            AND date_trunc('month', decided_at AT TIME ZONE 'Australia/Sydney')
              = date_trunc('month', now() AT TIME ZONE 'Australia/Sydney')`,
        [orgId],
      ),
      db.query<{ design_id: string }>(
        `SELECT design_id FROM design_versions WHERE org_id = $1 AND submitted_by = $2
         UNION
         SELECT k.design_id FROM decision_recommendations r
           JOIN decision_records k ON k.id = r.decision_id AND k.status = 'draft'
          WHERE $3 AND r.org_id = $1 AND r.person_id = $2`,
        [orgId, worker.id, !can(worker.roles, "decisions.decide")],
      ),
      asking(worker),
      after.conditions(orgId),
      after.patterns(orgId),
    ]);
    const mine = new Set(own.rows.map((row) => row.design_id));
    const ending = exceptions.filter((each) => each.state === "ending");
    return {
      toSign: await toSign(
        orgId,
        all.filter((each) => each.review?.status === "drafted" && !mine.has(each.id)),
      ),
      stopped: all.filter((each) => each.review?.status === "stopped"),
      messages,
      exceptions: [...ending, ...exceptions.filter((each) => each.state === "ended")],
      conditions: conditions.filter((each) => each.state !== "done"),
      pattern: patterns[0] ?? null,
      goLive: can(worker.roles, "testing.run")
        ? goLive.filter((each) => each.stage.waitingOn === "architect")
        : [],
      figures: {
        underWay: all.filter((each) =>
          ["queued", "running"].includes(each.review?.status ?? "none"),
        ).length,
        stuck: all.filter((each) => each.stuck).length,
        withTeams: all.filter((each) => each.who.turn === "project-team").length,
        exceptionsEnding: ending.length,
        signedThisMonth: signed.rows[0]?.n ?? 0,
      },
    };
  }

  return async (worker: Worker): Promise<Home> => {
    const { orgId, roles, teams } = worker;
    const has = (role: Worker["roles"][number]) => roles.includes(role);
    const reviewing = reviews(worker);
    const sees = reviewing || has("project_team");
    const teamIds = teams.map((team) => team.id);
    const all = sees ? await store.list(orgId, teamsSeen(worker)) : [];
    const own = all.filter((each) => teamIds.includes(each.team.id));
    const live =
      sees && worker.features.includes("assurance-team") ? await goLivePages(db).rows(worker) : [];
    const [waiting, conditions, architect, versions, signed, administrator, finished] =
      await Promise.all([
        has("project_team") ? teamTasks(orgId, own, teamIds) : null,
        has("project_team") ? conditionTasks(orgId, own) : [],
        reviewing ? architectHome(worker, all, live) : null,
        has("rules_owner") ? rules(db).versions(orgId) : null,
        has("risk_audit") ? register(db).signed(orgId, NEWLY_SIGNED) : null,
        can(roles, "overview.read") ? administratorHome(db, orgId, practice, writing) : null,
        sees ? justFinished(orgId, teamsSeen(worker)) : [],
      ]);
    const inUse = versions?.find((each) => each.status === "published")?.number ?? 0;
    return {
      projectTeam: waiting && {
        waiting: [...waiting, ...conditions, ...goLiveTasks(live, own)].sort(
          (a, b) => Date.parse(b.since) - Date.parse(a.since),
        ),
        designs: own,
      },
      namedArchitect: architect,
      rulesOwner: versions && {
        waiting: versions.filter(
          (each) => each.number > inUse && (each.status === "draft" || each.status === "broken"),
        ),
      },
      riskAudit: signed && { newlySigned: signed },
      administrator,
      justFinished: finished,
    };
  };
}
