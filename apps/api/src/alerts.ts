import { PASS_MARKS } from "@arch-desk/architecture";
import { titleOf } from "./accuracy.ts";
import { type Budget, budgetOf, heldByBudget } from "./budget.ts";
import type { Db } from "./db.ts";
import type { Log } from "./log.ts";
import { countFailedSignIns } from "./sign-in-failures.ts";

// The six alerts (docs/operations.md 2). A check works out what's wrong now. Something new opens
// an alert, and an alert whose cause has gone is closed. docs/monitoring.md says what to do about
// each one, so change both together.

/** Every number the rules use. */
export const RULES = {
  /** A review should start within this long. A whole draft is due in 30 minutes (NFR-01). */
  queueMinutes: 10,
  /** How long a review that failed stays here, if nobody carries on or handles it. */
  reviewDays: 7,
  findings: {
    /** The marks that count as lately, and the ones before them that say what's usual. */
    days: 30,
    usualDays: 180,
    /** Fewer marks or wrong ones than this, and one bad day would open it. */
    leastMarks: 10,
    leastWrong: 4,
    /** With fewer marks before than this, usual is the most the accuracy test allows. */
    leastUsual: 20,
    /** How much more of them are wrong: 15 in each 100. */
    more: 0.15,
  },
  signIns: {
    /** In the last hour. Fewer is people making mistakes. */
    least: 10,
    /** Times the hourly average of the week before. */
    times: 3,
    usualDays: 7,
  },
  /** How long a sign-in by the backup admin counts, once someone has handled its alert. */
  backupDays: 7,
  // Spending uses WARN_AT in budget.ts, which Settings uses too.
} as const;

/** The most of its findings that may be false alarms before an agent misses its pass mark. */
const ALLOWED_WRONG =
  1 - (PASS_MARKS.find((mark) => mark.name === "Findings that aren't false alarms")?.least ?? 0.8);

/** The jobs that are a review somebody waits for. */
const REVIEWS = ["design-review", "go-live-review", "portfolio-plan"];
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export type AlertKind = "queue" | "review" | "findings" | "sign-ins" | "backup-admin" | "budget";

/** What each kind keeps: ids and counts, and never a design's words. */
type Cause =
  | { kind: "queue"; subject: "queue"; detail: { waiting: number; minutes: number } }
  | {
      kind: "review";
      subject: string;
      detail: {
        trouble: "failed" | "limit";
        /** One of these two. */
        design: string | null;
        review: string | null;
        version: number | null;
        trace: string | null;
      };
    }
  | {
      kind: "findings";
      subject: string;
      detail: { agent: string; wrong: number; marks: number; usual: number };
    }
  | { kind: "sign-ins"; subject: "sign-ins"; detail: { failures: number; usual: number } }
  /** One for each sign-in, by its entry in the audit log. */
  | { kind: "backup-admin"; subject: string; detail: { person: string } }
  | {
      kind: "budget";
      subject: "near" | "reached";
      detail: Pick<Budget, "spentUsd" | "monthlyUsd">;
    };

const ago = (ms: number) => new Date(Date.now() - ms);

async function queue(db: Db, orgId: string): Promise<Cause[]> {
  // A review that waits for the budget has the spending alert.
  const { rows } = await db.query<{ waiting: number; minutes: number | null }>(
    `SELECT count(*)::int AS waiting,
            floor(extract(epoch FROM now() - min(j.queued_at)) / 60)::int AS minutes
       FROM jobs j
      WHERE j.org_id = $1 AND j.status = 'queued' AND j.kind = ANY($2::text[])
        AND j.queued_at < now() - $3 * interval '1 minute' AND NOT ${heldByBudget("j")}`,
    [orgId, REVIEWS, RULES.queueMinutes],
  );
  const { waiting = 0, minutes } = rows[0] ?? {};
  return waiting
    ? [{ kind: "queue", subject: "queue", detail: { waiting, minutes: minutes ?? 0 } }]
    : [];
}

async function reviews(db: Db, orgId: string): Promise<Cause[]> {
  // Only while it's still the last word: carrying on, or a new version, ends it.
  const { rows } = await db.query<{
    id: string;
    attempts: number;
    trouble: "failed" | "limit";
    trace_id: string | null;
    ref: string;
    design_id: string | null;
    design_version: number | null;
  }>(
    `SELECT j.id, j.attempts, j.trouble, j.trace_id, j.ref, r.design_id, r.design_version
       FROM jobs j LEFT JOIN design_reviews r ON j.kind = 'design-review' AND r.id::text = j.ref
      WHERE j.org_id = $1 AND j.kind = ANY($2::text[]) AND j.trouble IS NOT NULL
        AND j.finished_at > now() - $3 * interval '1 day'
        AND NOT EXISTS (SELECT 1 FROM jobs n
                         WHERE n.kind = j.kind AND n.ref = j.ref AND n.created_at > j.created_at)
        AND (r.id IS NULL OR (r.status = 'stopped'
             AND NOT EXISTS (SELECT 1 FROM design_versions v
                              WHERE v.design_id = r.design_id AND v.version > r.design_version)))`,
    [orgId, REVIEWS, RULES.reviewDays],
  );
  return rows.map((row) => ({
    kind: "review",
    // A review that carries on and fails again is a new alert.
    subject: `${row.id}:${String(row.attempts)}`,
    detail: {
      trouble: row.trouble,
      design: row.design_id,
      review: row.design_id ? null : row.ref,
      version: row.design_version,
      trace: row.trace_id,
    },
  }));
}

export interface MarkCounts {
  marks: number;
  wrong: number;
  marksBefore: number;
  wrongBefore: number;
}

/** The share that's usually wrong, when this is clearly more than that. Otherwise null. */
export function moreThanUsual(of: MarkCounts): number | null {
  const { leastMarks, leastWrong, leastUsual, more } = RULES.findings;
  if (of.marks < leastMarks || of.wrong < leastWrong) return null;
  const usual = of.marksBefore >= leastUsual ? of.wrongBefore / of.marksBefore : ALLOWED_WRONG;
  // So exactly 15 more isn't missed over the last digit of a fraction.
  return of.wrong / of.marks >= usual + more - 1e-9 ? usual : null;
}

async function findings(db: Db, orgId: string): Promise<Cause[]> {
  // A finding that two agents raised counts for both. Every version of an agent counts together.
  const { rows } = await db.query<MarkCounts & { agent: string }>(
    `SELECT split_part(raised.by, '@', 1) AS agent,
            count(*) FILTER (WHERE lately)::int AS marks,
            count(*) FILTER (WHERE lately AND NOT is_right)::int AS wrong,
            count(*) FILTER (WHERE NOT lately)::int AS "marksBefore",
            count(*) FILTER (WHERE NOT lately AND NOT is_right)::int AS "wrongBefore"
       FROM (SELECT f.body, m.is_right, m.marked_at > now() - $2 * interval '1 day' AS lately
               FROM finding_marks m
               JOIN design_reviews r ON r.id = m.review_id
               JOIN design_findings f ON f.review_id = m.review_id AND f.id = m.finding_id
              WHERE r.org_id = $1 AND m.marked_at > now() - $3 * interval '1 day') AS marked
      CROSS JOIN LATERAL jsonb_array_elements_text(marked.body -> 'raisedBy') AS raised (by)
      GROUP BY 1 ORDER BY 1`,
    [orgId, RULES.findings.days, RULES.findings.days + RULES.findings.usualDays],
  );
  return rows.flatMap((row): Cause[] => {
    const usual = moreThanUsual(row);
    const { agent, wrong, marks } = row;
    return usual === null
      ? []
      : [{ kind: "findings", subject: agent, detail: { agent, wrong, marks, usual } }];
  });
}

/** Failures an hour, usually, when this many is a jump. Otherwise null. */
export function jumped(lastHour: number, weekBefore: number): number | null {
  const { least, times, usualDays } = RULES.signIns;
  const usual = weekBefore / (usualDays * 24);
  return lastHour >= least && lastHour >= usual * times ? usual : null;
}

async function signIns(db: Db, orgId: string): Promise<Cause[]> {
  const lastHour = await countFailedSignIns(db, orgId, ago(HOUR_MS));
  if (lastHour < RULES.signIns.least) return [];
  const all = await countFailedSignIns(db, orgId, ago(HOUR_MS + RULES.signIns.usualDays * DAY_MS));
  const usual = jumped(lastHour, all - lastHour);
  return usual === null
    ? []
    : [{ kind: "sign-ins", subject: "sign-ins", detail: { failures: lastHour, usual } }];
}

/**
 * With single sign-on, the backup admin's passkey is for when the provider is down, so each use of it
 * is one to check. It stays until someone handles it.
 */
async function backupAdmin(db: Db, orgId: string): Promise<Cause[]> {
  const { rows } = await db.query<{ id: string | number; person: string }>(
    `SELECT l.id, l.actor_id AS person FROM audit_log l
      WHERE l.org_id = $1 AND l.action = 'auth.sign_in' AND l.detail @> '{"backup": true}'
        AND (l.at > now() - $2 * interval '1 day'
             OR EXISTS (SELECT 1 FROM alerts a
                         WHERE a.org_id = $1 AND a.kind = 'backup-admin' AND a.subject = l.id::text
                           AND a.closed_at IS NULL AND a.handled_at IS NULL))
      ORDER BY l.id`,
    [orgId, RULES.backupDays],
  );
  return rows.map(({ id, person }) => ({
    kind: "backup-admin",
    subject: String(id),
    detail: { person },
  }));
}

async function spending(db: Db, orgId: string): Promise<Cause[]> {
  const { state, spentUsd, monthlyUsd } = await budgetOf(db, orgId);
  // Used up is a new alert, even when someone has handled the warning before it.
  return state === "near" || state === "reached"
    ? [{ kind: "budget", subject: state, detail: { spentUsd, monthlyUsd } }]
    : [];
}

/**
 * Checks one organisation, and opens and closes its alerts. Two servers can both call it: whoever
 * comes second finds the organisation held and leaves it, so neither undoes the other's work.
 */
export async function checkAlerts(db: Db, orgId: string, log: Log): Promise<void> {
  const lines = await db.transaction(async (tx) => {
    const said: Parameters<Log>[] = [];
    const { rows: held } = await tx.query(
      "SELECT 1 FROM organisations WHERE id = $1 FOR NO KEY UPDATE SKIP LOCKED",
      [orgId],
    );
    if (!held.length) return said;
    const causes: Cause[] = [];
    for (const rule of [queue, reviews, findings, signIns, backupAdmin, spending]) {
      causes.push(...(await rule(tx, orgId)));
    }
    const { rows: open } = await tx.query<{ id: string; kind: AlertKind; subject: string }>(
      "SELECT id, kind, subject FROM alerts WHERE org_id = $1 AND closed_at IS NULL",
      [orgId],
    );
    for (const cause of causes) {
      const { kind, subject } = cause;
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO alerts (org_id, kind, subject, detail) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (org_id, kind, subject) WHERE closed_at IS NULL
         DO UPDATE SET detail = EXCLUDED.detail RETURNING id`,
        [orgId, kind, subject, JSON.stringify(cause.detail)],
      );
      const id = rows[0]?.id;
      // One that was open already only has its numbers brought up to date.
      if (!id || open.some((each) => each.id === id)) continue;
      const about =
        cause.kind === "review"
          ? {
              trace: cause.detail.trace,
              trouble: cause.detail.trouble,
              ...(cause.detail.design ? { design: cause.detail.design } : {}),
            }
          : cause.kind === "findings"
            ? { agent: cause.detail.agent }
            : {};
      said.push(["alert-opened", { level: "warn", alert: id, kind, org: orgId, ...about }]);
    }
    const gone = open.filter(
      (each) => !causes.some(({ kind, subject }) => kind === each.kind && subject === each.subject),
    );
    for (const { id, kind } of gone) {
      await tx.query("UPDATE alerts SET closed_at = now() WHERE id = $1", [id]);
      said.push(["alert-closed", { alert: id, kind, org: orgId }]);
    }
    return said;
  });
  // Said once it's saved, so the log never has an alert the database doesn't.
  for (const line of lines) log(...line);
}

/** An alert in words. The web app adds where to go. */
export interface Alert {
  id: string;
  kind: AlertKind;
  title: string;
  detail: string;
  /** What to do about it. */
  todo: string;
  openedAt: string;
  /** What to look for in the log, when it's about one review. */
  trace: string | null;
}

const money = (usd: number) => `US$${usd.toFixed(2)}`;
const percent = (share: number) => `${String(Math.round(share * 100))}%`;
const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

function inWords(cause: Cause, person: string | null): Pick<Alert, "title" | "detail" | "todo"> {
  switch (cause.kind) {
    case "queue": {
      const { waiting, minutes } = cause.detail;
      return {
        title: "Reviews are waiting too long to start",
        detail: `${count(waiting, "review")} waited more than ${String(RULES.queueMinutes)} minutes. The longest is at ${count(minutes, "minute")}.`,
        todo: "Check the review engine is running",
      };
    }
    case "review": {
      const { trouble, design, review, version } = cause.detail;
      const what = design
        ? `The review of ${design}`
        : review?.startsWith("PP-")
          ? `Portfolio plan ${review}`
          : `Go-live review ${(review ?? "").slice(0, 8)}`;
      return {
        title: trouble === "limit" ? `${what} stopped at a limit` : `${what} failed`,
        detail: design
          ? `Version ${String(version)} has no draft to sign. What the agents finished is kept.`
          : "It has no result yet. Its page says why.",
        todo: design ? "Ask a reviewer to read why, then carry on" : "Ask a reviewer to read why",
      };
    }
    case "findings": {
      const { agent, wrong, marks, usual } = cause.detail;
      return {
        title: `The ${titleOf(agent).toLowerCase()} is wrong more than usual`,
        detail: `Reviewers marked ${count(marks, "finding")} of its in ${String(RULES.findings.days)} days, and ${String(wrong)} were wrong. Usual is ${percent(usual)}.`,
        todo: "Ask the people who marked them what it got wrong",
      };
    }
    case "sign-ins": {
      const { failures, usual } = cause.detail;
      return {
        title: "Failed sign-ins have jumped",
        detail: `${String(failures)} failed in an hour. Usual is ${usual < 1 ? "less than 1" : `about ${String(Math.round(usual))}`}.`,
        todo: "Check the audit log for who and when",
      };
    }
    case "backup-admin":
      return {
        title: "The backup admin signed in",
        detail: `${person ?? "Someone"} signed in with the backup passkey, not a work login. It's only for when work logins are down.`,
        todo: "Check with them that it was needed",
      };
    case "budget": {
      const { spentUsd, monthlyUsd } = cause.detail;
      const amounts = `${money(spentUsd)} of ${money(monthlyUsd ?? 0)} is spent.`;
      return cause.subject === "reached"
        ? {
            title: "This month's AI budget is used up",
            detail: `${amounts} New reviews wait.`,
            todo: "Raise the budget, or wait for next month",
          }
        : {
            title: "This month's AI budget is nearly used",
            detail: `${amounts} New reviews wait once it's gone.`,
            todo: "Check the monthly budget",
          };
    }
  }
}

/** What's open and not handled, newest first. */
export async function openAlerts(db: Db, orgId: string): Promise<Alert[]> {
  const { rows } = await db.query<Cause & { id: string; opened_at: Date; person: string | null }>(
    `SELECT a.id, a.kind, a.subject, a.detail, a.opened_at, p.name AS person
       FROM alerts a LEFT JOIN people p ON p.id = a.detail ->> 'person'
      WHERE a.org_id = $1 AND a.closed_at IS NULL AND a.handled_at IS NULL
      ORDER BY a.opened_at DESC, a.id`,
    [orgId],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    ...inWords(row, row.person),
    openedAt: new Date(row.opened_at).toISOString(),
    trace: row.kind === "review" ? row.detail.trace : null,
  }));
}

/** Takes an alert off Home. It can't come back until its cause has gone. False: it isn't there. */
export const handleAlert = (db: Db, orgId: string, id: string, byId: string): Promise<boolean> =>
  db.transaction(async (tx) => {
    const { rows } = await tx.query<{ kind: AlertKind }>(
      `UPDATE alerts SET handled_at = now(), handled_by = $3
        WHERE org_id = $1 AND id::text = $2 AND closed_at IS NULL AND handled_at IS NULL
        RETURNING kind`,
      [orgId, id, byId],
    );
    if (!rows[0]) return false;
    await tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'alert.handle', $3::jsonb)",
      [byId, orgId, JSON.stringify({ alert: id, kind: rows[0].kind })],
    );
    return true;
  });
