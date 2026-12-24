import { theFive } from "@arch-desk/architecture";
import type { Task } from "@arch-desk/schemas";
import { MODELS, modelIdFor } from "@arch-desk/engine";
import { budgetOf } from "./budget.ts";
import { agentLabel, agentName } from "./board.ts";
import { DESK_ASSISTANT } from "./desk-agent.ts";
import { agentScore, allScores, modelName, standingOf } from "./accuracy.ts";
import { type Alert, openAlerts } from "./alerts.ts";
import { type AuditEntry, auditPage } from "./audit-words.ts";
import type { Db } from "./db.ts";
import { engineStatus } from "./jobs.ts";
import { modelChoice } from "./model-choice.ts";
import { AWAY_DAYS, people } from "./people.ts";
import { type RealMarks, realMarks } from "./real-marks.ts";
import { rules } from "./rules.ts";
import { countFailedSignIns } from "./sign-in-failures.ts";
import { uptime, type Uptime, UPTIME_DAYS } from "./uptime.ts";

// The administrator's Home: how arch-desk is running. Every figure is measured from its own
// records. Where there isn't enough to measure yet it's null, and the page says so.

/** How far back speed looks, the same as uptime, and how many it takes before an average means anything. */
const SPEED_DAYS = UPTIME_DAYS;
const ENOUGH = 3;
/** A draft is due this long after a complete design comes in (docs/architecture.md 8, NFR-01). */
const DRAFT_MINUTES = 30;
const CHANGES = 4;
const PLATFORM_CHANGES = 6;
const WEEK_DAYS = 7;
/** How many of the agents' latest steps show. */
const ACTIVITY = 12;
const DAY_MS = 86_400_000;
/** A daily backup, and two hours to spare. */
const BACKUP_LATE_MS = 26 * 3_600_000;
/** In the audit log, but they change nothing. */
const NOT_CHANGES = ["auth.sign_in", "auth.sign_in.refused", "desk.ask"];

export interface AdministratorHome {
  /** People with access. */
  people: number;
  /** How many of them haven't been active for that many days. */
  away: { count: number; days: number };
  speed: {
    /** How many it takes before there's an average, and the days they're from. */
    needs: number;
    days: number;
    /** From a design coming in to its signature. */
    signed: { count: number; averageHours: number | null };
    /** From a complete design coming in to its draft, for reviews that ran here. */
    drafts: { count: number; averageMinutes: number | null; inTime: number; target: number };
  };
  /** Architecture Team's agents on the models they use now. Not scored counts as not above. */
  accuracy: { above: number; scored: number; agents: number };
  /** What reviewers said about the agents' findings lately. */
  marks: RealMarks;
  uptime: Uptime & { days: number };
  /** Open and not handled. */
  alerts: Alert[];
  engine: { running: boolean; hasModel: boolean; uptime: Uptime };
  model: {
    /** What the reviewers are set to use. */
    names: string[];
    tested: boolean;
    untested: string[];
    /** Rules in code answer instead, so no model is used. */
    practice: boolean;
    /** The model that still writes in a draft then, or null. */
    writingHelp: string | null;
    /** What answered in the newest review that ran here, from its own record. Null: none has. */
    ran: { by: string; at: string } | null;
  };
  /** Where the rules come from, or null before a repo is connected. */
  rules: {
    repo: string;
    branch: string;
    lastSyncedAt: string | null;
    /** The last sync anyone started didn't work. */
    syncFailed: boolean;
  } | null;
  /** The version reviews use, or null when none is published. */
  inUse: { number: number; publishedAt: string | null } | null;
  signIn: { failedToday: number };
  /** The newest daily backup that restored cleanly, or null before the first. */
  backups: { checkedAt: string | null; late: boolean };
  changes: AuditEntry[];
  /** The latest changes to the platform itself: people, settings, connections and rules. */
  platform: AuditEntry[];
  week: { days: number; sentIn: number; signed: number; spentUsd: number };
  /** Work of every kind. */
  queue: { waiting: number; running: number };
  /** Designs in an AI review now: with the agents, or waiting for them. */
  reviews: { running: number; waiting: number };
  /** The agents at work now, by name. */
  working: string[];
  /** What they're doing and did last, newest first. It has ids, never a design's name. */
  activity: {
    agent: string;
    label: string;
    says: string;
    version: number;
    at: string;
    working: boolean;
  }[];
  budget: {
    spentUsd: number;
    monthlyUsd: number | null;
    state: "none" | "ok" | "near" | "reached";
  };
}

interface WeekRow {
  sentIn: number;
  signed: number;
  spentUsd: number;
  waiting: number;
  running: number;
  reviewing: number;
  reviewsWaiting: number;
  asking: boolean;
}
const WEEK = `
  SELECT (SELECT count(DISTINCT design_id)::int FROM design_versions
           WHERE org_id = $1 AND submitted_at > now() - $2 * interval '1 day') AS "sentIn",
         (SELECT count(*)::int FROM decision_records
           WHERE org_id = $1 AND kind = 'design' AND issued IS NOT NULL
             AND decided_at > now() - $2 * interval '1 day') AS signed,
         (SELECT COALESCE(sum(cost_usd), 0)::float8 FROM model_usage
           WHERE org_id = $1 AND at > now() - $2 * interval '1 day') AS "spentUsd",
         (SELECT count(*)::int FROM jobs WHERE org_id = $1 AND status = 'queued') AS waiting,
         (SELECT count(*)::int FROM jobs WHERE org_id = $1 AND status = 'running') AS running,
         (SELECT count(*)::int FROM jobs WHERE org_id = $1 AND status = 'running'
             AND kind = 'design-review') AS reviewing,
         (SELECT count(*)::int FROM jobs WHERE org_id = $1 AND status = 'queued'
             AND kind = 'design-review') AS "reviewsWaiting",
         EXISTS (SELECT 1 FROM jobs WHERE org_id = $1 AND status = 'running'
                    AND kind = 'desk-question') AS asking`;

/** The last week in four numbers, who's working now, and the last things they did. */
async function workOf(
  db: Db,
  orgId: string,
): Promise<
  Pick<AdministratorHome, "week" | "queue" | "reviews" | "working" | "activity"> & {
    ran: AdministratorHome["model"]["ran"];
  }
> {
  const [counts, reviews] = await Promise.all([
    db.query<WeekRow>(WEEK, [orgId, WEEK_DAYS]),
    db.query<{ design: string; version: number; tasks: Task[]; live: boolean; loaded: boolean }>(
      `SELECT r.design_id AS design, r.design_version AS version, r.tasks,
              EXISTS (SELECT 1 FROM jobs j WHERE j.kind = 'design-review' AND j.ref = r.id::text
                         AND j.status = 'running') AS live,
              EXISTS (SELECT 1 FROM loaded_reviews l WHERE l.review_id = r.id) AS loaded
         FROM design_reviews r WHERE r.org_id = $1 ORDER BY r.updated_at DESC LIMIT 20`,
      [orgId],
    ),
  ]);
  const row = counts.rows[0];
  if (!row) throw new Error("The database gave no counts");
  const { sentIn, signed, spentUsd, waiting, running, asking } = row;
  // A review made in a coding agent only says what it used, so it doesn't count here.
  const ran = reviews.rows
    .filter((each) => !each.loaded)
    .flatMap((each) => each.tasks)
    .flatMap(({ status, model, finishedAt }) =>
      status === "done" && finishedAt ? [{ by: modelName(model), at: finishedAt }] : [],
    )
    .reduce<AdministratorHome["model"]["ran"]>(
      (newest, each) => (newest && newest.at >= each.at ? newest : each),
      null,
    );
  const DOES: Record<string, [now: string, done: string]> = {
    plan: ["Planning", "Planned"],
    join: ["Drafting", "Drafted"],
  };
  const activity = reviews.rows.flatMap(({ design, version, tasks, live, loaded }) =>
    tasks.flatMap((task): AdministratorHome["activity"] => {
      const [now, done] = DOES[task.step] ?? ["Reviewing", "Reviewed"];
      const working = live && task.status === "running";
      const at = working ? task.startedAt : task.finishedAt;
      if (!at || !(working || task.status === "done")) return [];
      const says = `${working ? now : done} ${design}${loaded ? " in a coding agent" : ""}`;
      const { agent } = task;
      return [{ agent: agentName(agent), label: agentLabel(agent), says, version, at, working }];
    }),
  );
  return {
    week: { days: WEEK_DAYS, sentIn, signed, spentUsd },
    queue: { waiting, running },
    reviews: { running: row.reviewing, waiting: row.reviewsWaiting },
    ran,
    working: [
      ...new Set([
        ...activity.filter((each) => each.working).map((each) => each.agent),
        ...(asking ? [DESK_ASSISTANT] : []),
      ]),
    ],
    activity: activity
      .sort((a, b) => Number(b.working) - Number(a.working) || Date.parse(b.at) - Date.parse(a.at))
      .slice(0, ACTIVITY),
  };
}

/** A new version, sent in after a signature, starts the count again. */
const SIGNED = `
  SELECT count(*)::int AS n,
         avg(greatest(extract(epoch FROM k.decided_at - first.at), 0))::float8 / 3600 AS hours
    FROM decision_records k
    JOIN design_reviews r ON r.id = k.review_id
   CROSS JOIN LATERAL (
     SELECT min(v.submitted_at) AS at FROM design_versions v
      WHERE v.design_id = r.design_id AND v.version <= r.design_version
        AND v.version > COALESCE((SELECT max(b.design_version) FROM decision_records was
                                    JOIN design_reviews b ON b.id = was.review_id
                                   WHERE was.design_id = r.design_id AND was.issued IS NOT NULL
                                     AND b.design_version < r.design_version), 0)) AS first
   WHERE k.org_id = $1 AND k.kind = 'design' AND k.issued IS NOT NULL
     AND k.decided_at > now() - $2 * interval '1 day'`;

const DRAFTED = `
  SELECT count(*)::int AS n, avg(took)::float8 AS minutes,
         count(*) FILTER (WHERE took <= $3)::int AS "inTime"
    FROM (SELECT extract(epoch FROM j.finished_at - v.submitted_at) / 60 AS took
            FROM jobs j
            JOIN design_reviews r ON r.id::text = j.ref
            JOIN design_versions v ON v.design_id = r.design_id AND v.version = r.design_version
           WHERE j.org_id = $1 AND j.kind = 'design-review' AND j.status = 'done'
             AND j.finished_at > now() - $2 * interval '1 day') AS each`;

async function speedOf(db: Db, orgId: string): Promise<AdministratorHome["speed"]> {
  const [signed, drafted] = await Promise.all([
    db.query<{ n: number; hours: number | null }>(SIGNED, [orgId, SPEED_DAYS]),
    db.query<{ n: number; minutes: number | null; inTime: number }>(DRAFTED, [
      orgId,
      SPEED_DAYS,
      DRAFT_MINUTES,
    ]),
  ]);
  const [s, d] = [signed.rows[0], drafted.rows[0]];
  const enough = (n: number | undefined, average: number | null | undefined) =>
    (n ?? 0) >= ENOUGH ? (average ?? null) : null;
  return {
    needs: ENOUGH,
    days: SPEED_DAYS,
    signed: { count: s?.n ?? 0, averageHours: enough(s?.n, s?.hours) },
    drafts: {
      count: d?.n ?? 0,
      averageMinutes: enough(d?.n, d?.minutes),
      inTime: d?.inTime ?? 0,
      target: DRAFT_MINUTES,
    },
  };
}

/** The database's container writes this after each daily backup restores (deploy/container/db). */
async function lastBackup(db: Db): Promise<Date | null> {
  const { rows } = await db.query<{ at: Date }>("SELECT checked_at AS at FROM backup_checks");
  return rows[0]?.at ?? null;
}

export async function administratorHome(
  db: Db,
  orgId: string,
  practice = false,
  writing: string | null = null,
): Promise<AdministratorHome> {
  const [everyone, speed, up, engineUp, alerts, engine, choice, scores, connection, versions] =
    await Promise.all([
      people(db).list(orgId),
      speedOf(db, orgId),
      uptime(db, "server"),
      uptime(db, "engine"),
      openAlerts(db, orgId),
      engineStatus(db),
      modelChoice(db, orgId),
      allScores(db, orgId),
      rules(db).connection(orgId),
      rules(db).versions(orgId),
    ]);
  const [failedToday, log, settings, ruled, checkedAt, { ran, ...work }, budget, marks] =
    await Promise.all([
      countFailedSignIns(db, orgId, new Date(Date.now() - DAY_MS)),
      auditPage(db, orgId, null, NOT_CHANGES),
      auditPage(db, orgId, null, NOT_CHANGES, { kind: "settings" }),
      auditPage(db, orgId, null, NOT_CHANGES, { kind: "rules" }),
      lastBackup(db),
      workOf(db, orgId),
      budgetOf(db, orgId),
      realMarks(db, orgId),
    ]);
  const agents = theFive();
  const scored = agents.flatMap(
    (agent) => agentScore(agent, modelIdFor(agent, choice), scores) ?? [],
  );
  const used = [...new Set(agents.map((agent) => modelIdFor(agent, choice)))];
  const tested = (model: string) => standingOf(model, scores).state === "tested";
  const inUse = versions.find((each) => each.status === "published");
  return {
    people: everyone.length,
    away: { count: everyone.filter((each) => each.away).length, days: AWAY_DAYS },
    speed,
    accuracy: {
      above: scored.filter((score) => score.passes).length,
      scored: scored.length,
      agents: agents.length,
    },
    marks: marks.all,
    uptime: { ...up, days: UPTIME_DAYS },
    alerts,
    engine: { ...engine, uptime: engineUp },
    model: {
      practice,
      writingHelp: writing,
      names: used.map(modelName),
      tested: used.every(tested),
      untested: MODELS.filter(({ id }) => !tested(id)).map(({ name }) => name),
      ran,
    },
    rules: connection && {
      repo: connection.repo,
      branch: connection.branch,
      lastSyncedAt: connection.lastSyncedAt,
      syncFailed: connection.lastProblem !== null,
    },
    inUse: inUse ? { number: inUse.number, publishedAt: inUse.publishedAt } : null,
    signIn: { failedToday },
    backups: {
      checkedAt: checkedAt?.toISOString() ?? null,
      late: !checkedAt || Date.now() - checkedAt.getTime() > BACKUP_LATE_MS,
    },
    changes: log.entries.slice(0, CHANGES),
    platform: [...settings.entries, ...ruled.entries]
      .sort((a, b) => b.id - a.id)
      .slice(0, PLATFORM_CHANGES),
    ...work,
    budget: {
      spentUsd: budget.spentUsd,
      monthlyUsd: budget.monthlyUsd,
      state: budget.state,
    },
  };
}
