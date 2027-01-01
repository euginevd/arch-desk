import {
  type Attempt,
  type Evidence,
  evidenceText,
  gapsIn,
  type PlannedIssue,
  type Spec,
} from "@arch-desk/factory";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { DesignRefused } from "./design-refused.ts";
import { type BuildStatus, holdOf } from "./factory-hold.ts";
import { cancel, engineStatus, enqueue } from "./jobs.ts";
import type { ProviderTerms } from "./provider-terms.ts";
import { requests } from "./requests.ts";
import { threatModels } from "./threat-models.ts";
import { secret } from "./vault.ts";
import type { Worker } from "./roles.ts";

// Software Factory (docs/software-factory.md): what people do with a build. A delivery lead starts
// one from a signed design. A security reviewer approves its release, and never their own. The engine
// does the work between, in factory-job.ts.

/** The job that does a build's next step. Its ref is the build's id. */
export const FACTORY_STEP = "factory-step";

export interface BuildRow {
  id: string;
  org_id: string;
  request_id: string;
  design_id: string;
  design_name: string;
  design_version: number;
  decision_id: string;
  status: BuildStatus;
  held_from: BuildStatus | null;
  started_by: string;
  starter: string;
  started_at: Date;
  ended_at: Date | null;
  lead_id: string | null;
  spec: string;
  planned: string | null;
  problem: string | null;
  checked_commit: string | null;
  pack: string | null;
  parts: string | null;
  approved_by: string | null;
  approver: string | null;
  approved_at: Date | null;
  released_commit: string | null;
}
export interface IssueRow {
  n: number;
  issue: string;
  status: "todo" | "look" | "passed" | "merged";
  tries: number;
  commit_sha: string | null;
  why: string | null;
  said: string | null;
  read_by: string | null;
}
/** What one try found. `touches` is left out for the whole app. */
export type Found = Omit<Attempt, "touches" | "commit" | "passed">;
export interface TryRow {
  n: number;
  commit_sha: string;
  passed: boolean;
  found: string;
  at: Date;
}

const BUILD = `
  SELECT b.*, d.name AS design_name, s.name AS starter, a.name AS approver, l.lead_id
    FROM factory_builds b JOIN designs d ON d.id = b.design_id JOIN people s ON s.id = b.started_by
    LEFT JOIN people a ON a.id = b.approved_by
    LEFT JOIN request_delivery l ON l.request_id = b.request_id`;

const iso = (at: Date) => new Date(at).toISOString();
const isSecurity = (worker: Worker) => worker.specialties.includes("security");
const note = (db: Db, worker: Worker, action: string, detail: object) =>
  db.query(
    "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
    [worker.id, worker.orgId, action, JSON.stringify(detail)],
  );

export async function issuesOf(db: Db, id: string): Promise<IssueRow[]> {
  const { rows } = await db.query<IssueRow>(
    `SELECT i.n, i.issue, i.status, i.tries, i.commit_sha, i.why, i.said, p.name AS read_by
       FROM factory_issues i LEFT JOIN people p ON p.id = i.read_by
      WHERE i.build_id = $1 ORDER BY i.n`,
    [id],
  );
  return rows;
}
export async function triesOf(db: Db, id: string): Promise<TryRow[]> {
  const { rows } = await db.query<TryRow>(
    "SELECT n, commit_sha, passed, found, at FROM factory_tries WHERE build_id = $1 ORDER BY at, id",
    [id],
  );
  return rows;
}
export async function buildRow(db: Db, orgId: string, id: string, hold = false) {
  const { rows } = await db.query<BuildRow>(
    `${BUILD} WHERE b.org_id = $1 AND b.id = $2${hold ? " FOR UPDATE OF b" : ""}`,
    [orgId, id],
  );
  return rows[0] ?? null;
}

/** Whether the design it's built from is still the one in force. */
export async function stillSigned(db: Db, row: BuildRow): Promise<boolean> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM decision_records WHERE org_id = $1 AND design_id = $2 AND status = 'signed'`,
    [row.org_id, row.design_id],
  );
  return rows.length === 1 && rows[0]?.id === row.decision_id;
}

export function factory(db: Db, terms: Pick<ProviderTerms, "stop">) {
  async function view(worker: Worker, row: BuildRow) {
    const [issues, tries, hold] = await Promise.all([
      issuesOf(db, row.id),
      triesOf(db, row.id),
      holdOf(db, row.org_id),
    ]);
    const spec = JSON.parse(row.spec) as Spec;
    const shown = (n: number) =>
      tries
        .filter((each) => each.n === n)
        .map(({ found, commit_sha, passed, at }) => {
          const { gates, notes, diff } = JSON.parse(found) as Found;
          return { commit: commit_sha, passed, at: iso(at), gates, notes, diff };
        });
    const ended = row.status === "released" || row.status === "stopped";
    const reads = isSecurity(worker) && worker.id !== row.started_by && worker.id !== row.lead_id;
    const pack = row.pack ? (JSON.parse(row.pack) as Evidence) : null;
    return {
      ...{ id: row.id, request: row.request_id, status: row.status, problem: row.problem },
      design: { id: row.design_id, name: row.design_name, decision: row.decision_id },
      startedBy: row.starter,
      startedAt: iso(row.started_at),
      endedAt: row.ended_at && iso(row.ended_at),
      plan: row.planned,
      musts: pack?.musts ?? spec.musts.map((each) => ({ ...each, shown: false })),
      issues: issues.map((each) => {
        const { title, does, musts } = JSON.parse(each.issue) as PlannedIssue;
        return {
          ...{ n: each.n, title, does, musts, status: each.status, readBy: each.read_by },
          ...{ why: each.why, said: each.said, tries: shown(each.n) },
        };
      }),
      release: {
        tries: shown(0),
        commit: row.checked_commit,
        missing: pack ? gapsIn(pack) : [],
        approved:
          row.approver && row.approved_at ? { by: row.approver, at: iso(row.approved_at) } : null,
      },
      hold,
      can: {
        stop: !ended && (worker.id === row.lead_id || worker.id === row.started_by),
        again: row.status === "stuck" && worker.id === row.lead_id,
        approve: reads && !hold && (row.status === "approval" || row.status === "look"),
      },
    };
  }

  const refuse = (reason: ConstructorParameters<typeof DesignRefused>[0], why: string): never => {
    throw new DesignRefused(reason, why);
  };
  /** The build, held until this is saved. */
  async function take(tx: Db, worker: Worker, id: string): Promise<BuildRow> {
    return (await buildRow(tx, worker.orgId, id, true)) ?? refuse("missing", "No such build.");
  }
  /** Only a security reviewer who neither started it nor runs it, while nothing is held. */
  async function mayApprove(tx: Db, worker: Worker, row: BuildRow) {
    if (!isSecurity(worker)) refuse("not-yours", "A security reviewer does this.");
    if (worker.id === row.started_by || worker.id === row.lead_id) {
      refuse("not-yours", "Nobody approves their own build.");
    }
    if (await holdOf(tx, row.org_id)) refuse("not-ready", "Every release is held for now.");
    if (!(await stillSigned(tx, row))) {
      refuse("decided", "The signed design has changed since this build started. Start a new one.");
    }
  }
  const go = (tx: Db, row: Pick<BuildRow, "id" | "org_id">) =>
    enqueue(tx, { orgId: row.org_id, kind: FACTORY_STEP, ref: row.id });

  /** Why nobody can start one here now, or null. */
  async function whyNot(worker: Worker, requestId: string): Promise<string | null> {
    const request = await requests(db).open(worker, requestId);
    const design = request?.delivery?.design;
    if (!request?.delivery?.build || !design) return "It needs a signed design first.";
    if (request.kind === "retire") return "There's nothing to build when a system is retired.";
    if (!request.delivery.leads) return "Its delivery lead starts a build.";
    if (request.delivery.liveAt) return "It's live.";
    if (!request.delivery.build.musts.length) return "Its requirements have no must-haves to test.";
    if (await holdOf(db, worker.orgId)) return "Every build is stopped for now.";
    const { running, hasModel } = await engineStatus(db);
    if (!running || !hasModel) return "The AI agents aren't running. Ask an admin to start them.";
    const stop = await terms.stop(worker.orgId);
    if (stop) return stop;
    return (await budgetOf(db, worker.orgId)).state === "reached"
      ? "This month's AI budget is used up."
      : null;
  }

  return {
    /** The newest build of a request, and whether this person can start one. */
    async forRequest(worker: Worker, requestId: string) {
      const { rows } = await db.query<BuildRow>(
        `${BUILD} WHERE b.org_id = $1 AND b.request_id = $2 ORDER BY b.started_at DESC LIMIT 1`,
        [worker.orgId, requestId],
      );
      const [row] = rows;
      const open = row && row.status !== "stopped";
      return {
        build: row ? await view(worker, row) : null,
        whyNot: open ? "It has a build already." : await whyNot(worker, requestId),
      };
    },

    async one(worker: Worker, id: string) {
      const row = await buildRow(db, worker.orgId, id);
      return row && view(worker, row);
    },

    async list(worker: Worker) {
      const { rows } = await db.query<BuildRow>(
        `${BUILD} WHERE b.org_id = $1
          ORDER BY b.status IN ('approval', 'look') DESC, b.ended_at IS NULL DESC, b.started_at DESC LIMIT 100`,
        [worker.orgId],
      );
      const hold = await holdOf(db, worker.orgId);
      return {
        hold,
        lifts: hold !== null && isSecurity(worker),
        builds: rows.map((row) => ({
          ...{ id: row.id, request: row.request_id, status: row.status, design: row.design_name },
          ...{ startedBy: row.starter, startedAt: iso(row.started_at) },
          mine:
            (row.status === "approval" || row.status === "look") &&
            isSecurity(worker) &&
            worker.id !== row.started_by &&
            worker.id !== row.lead_id,
        })),
      };
    },

    async start(worker: Worker, requestId: string): Promise<string> {
      const stop = await whyNot(worker, requestId);
      if (stop) refuse("not-ready", stop);
      const store = requests(db);
      const request = await store.open(worker, requestId);
      const design = request?.delivery?.design;
      const musts = request?.delivery?.build?.musts;
      const signed = design && (await store.signedWords(worker.orgId, design.id));
      if (!request || !design || !musts || !signed?.text) {
        return refuse("not-ready", "The words of its signed design have been deleted.");
      }
      const threats = await threatModels(db).current(worker.orgId, design.id, signed.version);
      const words = (text: string | null | undefined) => text?.trim() || "Not written down.";
      const spec: Spec = {
        name: design.name,
        intent: [
          `# Intent: ${request.title ?? design.name}`,
          `## What was asked\n\n${words(request.words)}`,
          `## The problem\n\n${words(request.casePage?.problem)}`,
          `## How they'll know it worked\n\n${words(request.casePage?.measures)}`,
          `## Why it was backed\n\n${words(request.decided?.reasons)}`,
          "",
        ].join("\n\n"),
        spec: signed.text,
        musts: musts.map(({ n, text }) => ({ n, text })),
        threats: (threats?.model.threats ?? []).map(({ id, title, level, where }) => ({
          ...{ id, title, level, where },
        })),
      };
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO factory_builds (org_id, request_id, design_id, design_version, decision_id, started_by, spec)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (request_id) WHERE status NOT IN ('released', 'stopped') DO NOTHING RETURNING id`,
          [
            ...[worker.orgId, requestId, design.id, signed.version, signed.decision, worker.id],
            secret(JSON.stringify(spec)),
          ],
        );
        const id = rows[0]?.id ?? refuse("decided", "It has a build already.");
        await go(tx, { id, org_id: worker.orgId });
        await note(tx, worker, "factory.start", {
          ...{ build: id, request: requestId, design: design.id, decision: signed.decision },
        });
        return id;
      });
    },

    /** Ends one build for good. What it made so far is kept, and nothing of it is released. */
    async stop(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id);
        if (worker.id !== row.lead_id && worker.id !== row.started_by) {
          refuse("not-yours", "Its delivery lead stops it.");
        }
        if (row.status === "released" || row.status === "stopped") {
          refuse("decided", "It has finished already.");
        }
        await cancel(tx, { kind: FACTORY_STEP, ref: id });
        await tx.query(
          "UPDATE factory_builds SET status = 'stopped', ended_by = $2, ended_at = now() WHERE id = $1",
          [id, worker.id],
        );
        await note(tx, worker, "factory.stop", { build: id, design: row.design_id });
      });
    },

    /** Another go, once it got stuck. */
    async again(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id);
        if (worker.id !== row.lead_id) refuse("not-yours", "Its delivery lead says so.");
        if (row.status !== "stuck") refuse("not-ready", "It isn't waiting for you.");
        if (await holdOf(tx, row.org_id)) refuse("not-ready", "Every build is stopped for now.");
        await tx.query(
          "UPDATE factory_builds SET status = 'working', problem = NULL WHERE id = $1",
          [id],
        );
        await go(tx, row);
        await note(tx, worker, "factory.again", { build: id, design: row.design_id });
      });
    },

    /** Approves the exact commit this person read: one change, or the release. */
    async approve(worker: Worker, id: string, commit: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id);
        await mayApprove(tx, worker, row);
        if (row.status === "look") {
          const { rows } = await tx.query<{ n: number }>(
            `UPDATE factory_issues SET status = 'passed', read_by = $2, read_at = now()
              WHERE build_id = $1 AND status = 'look' AND commit_sha = $3 RETURNING n`,
            [id, worker.id, commit],
          );
          if (!rows[0]) refuse("decided", "It has changed since you opened it. Read it again.");
          await tx.query("UPDATE factory_builds SET status = 'working' WHERE id = $1", [id]);
          await note(tx, worker, "factory.read", {
            ...{ build: id, design: row.design_id, issue: rows[0]?.n, commit },
          });
        } else if (row.status === "approval") {
          if (row.checked_commit !== commit || !row.pack) {
            refuse("decided", "It has changed since you opened it. Read it again.");
          }
          const missing = gapsIn(JSON.parse(row.pack ?? "") as Evidence);
          if (missing.length) refuse("gap", missing.join(" "));
          await tx.query(
            `UPDATE factory_builds SET status = 'working', approved_by = $2, approved_at = now() WHERE id = $1`,
            [id, worker.id],
          );
          await note(tx, worker, "factory.approve", {
            ...{ build: id, design: row.design_id, decision: row.decision_id, commit },
          });
        } else refuse("not-ready", "Nothing is waiting for you here.");
        await go(tx, row);
      });
    },

    /** Sends the change, or the whole release, back to the agents with what to fix. */
    async sendBack(worker: Worker, id: string, commit: string, said: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id);
        await mayApprove(tx, worker, row);
        if (row.status === "look") {
          const { rows } = await tx.query(
            `UPDATE factory_issues SET status = 'todo', said = $3, tries = 0
              WHERE build_id = $1 AND status = 'look' AND commit_sha = $2 RETURNING n`,
            [id, commit, secret(said)],
          );
          if (!rows[0]) refuse("decided", "It has changed since you opened it. Read it again.");
        } else if (row.status === "approval" && row.checked_commit === commit) {
          await addFix(tx, id, `A security reviewer sent the release back. Fix this:\n\n${said}`);
        } else refuse("decided", "It has changed since you opened it. Read it again.");
        await tx.query(
          `UPDATE factory_builds SET status = 'working', checked_commit = NULL, pack = NULL,
                  pack_sha256 = NULL, parts = NULL WHERE id = $1`,
          [id],
        );
        await go(tx, row);
        await note(tx, worker, "factory.send-back", { build: id, design: row.design_id, commit });
      });
    },

    /** One action: stops every agent that's building, and holds every release. */
    async stopAll(worker: Worker, why: string): Promise<void> {
      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO factory_holds (org_id, by_id, why) VALUES ($1, $2, $3)
           ON CONFLICT (org_id) WHERE lifted_at IS NULL DO NOTHING`,
          [worker.orgId, worker.id, secret(why)],
        );
        const { rows } = await tx.query<{ id: string }>(
          `UPDATE factory_builds SET held_from = status, status = 'held'
            WHERE org_id = $1 AND status IN ('working', 'look', 'approval', 'stuck') RETURNING id`,
          [worker.orgId],
        );
        for (const { id } of rows) await cancel(tx, { kind: FACTORY_STEP, ref: id });
        await note(tx, worker, "factory.stop-all", { builds: rows.map(({ id }) => id) });
      });
    },

    /** Only a security reviewer lets them go on. Each picks up where it was. */
    async lift(worker: Worker): Promise<void> {
      if (!isSecurity(worker)) refuse("not-yours", "A security reviewer does this.");
      await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `UPDATE factory_holds SET lifted_by = $2, lifted_at = now()
            WHERE org_id = $1 AND lifted_at IS NULL RETURNING id`,
          [worker.orgId, worker.id],
        );
        if (!rows.length) refuse("decided", "Nothing is held.");
        const { rows: builds } = await tx.query<{ id: string; org_id: string; status: string }>(
          `UPDATE factory_builds SET status = held_from, held_from = NULL
            WHERE org_id = $1 AND status = 'held' RETURNING id, org_id, status`,
          [worker.orgId],
        );
        for (const each of builds) if (each.status === "working") await go(tx, each);
        await note(tx, worker, "factory.lift", { builds: builds.map(({ id }) => id) });
      });
    },

    /** The evidence pack to read or file, or its list of parts. */
    async evidence(
      orgId: string,
      id: string,
    ): Promise<{ text: string; parts: string | null } | null> {
      const row = await buildRow(db, orgId, id);
      if (!row?.pack) return null;
      return { text: evidenceText(JSON.parse(row.pack) as Evidence), parts: row.parts };
    },
  };
}

/** One more issue at the end, for something found once the others were merged. */
export async function addFix(tx: Db, id: string, does: string): Promise<void> {
  const issue: PlannedIssue = {
    title: "Fix what the release check found",
    ...{ does: does.slice(0, 6000), musts: [], touches: [] },
  };
  await tx.query(
    `INSERT INTO factory_issues (build_id, n, issue)
     SELECT $1, coalesce(max(n), 0) + 1, $2 FROM factory_issues WHERE build_id = $1`,
    [id, secret(JSON.stringify(issue))],
  );
}
