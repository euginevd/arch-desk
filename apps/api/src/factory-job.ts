import { join } from "node:path";
import {
  AgentFailed,
  type AgentCall,
  type Attempt,
  BUILD,
  checkRelease,
  type Evidence,
  FACTORY,
  fingerprint,
  MAIN,
  mustsShown,
  partsList,
  planBuild,
  type PlannedIssue,
  problemText,
  type Spec,
  tryIssue,
  type Used,
  Workspace,
} from "@arch-desk/factory";
import { type Agent, type LanguageModel, ModelRefused } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import {
  addFix,
  buildRow,
  type BuildRow,
  FACTORY_STEP,
  type Found,
  type IssueRow,
  issuesOf,
  stillSigned,
  triesOf,
} from "./factory.ts";
import { sha256 } from "./designs.ts";
import { holdOf } from "./factory-hold.ts";
import { hasFeature } from "./features.ts";
import { enqueue } from "./jobs.ts";
import type { JobContext, JobHandler } from "./loop.ts";
import { requests } from "./requests.ts";
import { secret } from "./vault.ts";
import { findWorker } from "./workers.ts";

// Does a build's next step, then queues the one after. Each step reads where the build is, does one
// thing and saves it, so a restart loses one step at most. Code decides what comes next, from the
// gates. No agent can merge, skip a gate or choose its own next step.

/** After this many tries at one issue it waits for its delivery lead. */
const MOST_TRIES = 4;
/** And after this many fixes of the whole app. */
const MOST_FIXES = 3;
const TWICE = "A gate failed twice.";
const WHY = { access: "It changes who can do or see something.", secrets: "It handles a secret." };

export function factoryStep(opts: {
  modelFor: (agent: Agent) => LanguageModel;
  /** Where the apps' repositories are kept. */
  folder: string;
}): JobHandler {
  const stuck = (tx: Db, id: string, problem: string) =>
    tx.query(
      "UPDATE factory_builds SET status = 'stuck', problem = $2 WHERE id = $1 AND status = 'working'",
      [id, secret(problem)],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const row = await buildRow(db, job.orgId, job.ref);
      if (row?.status !== "working" || (await holdOf(db, job.orgId)))
        return context.finish({ status: "done" });
      if (!(await hasFeature(db, job.orgId, "software-factory"))) {
        return context.finish({ status: "done" }, async (tx) => {
          await stuck(tx, row.id, "Software Factory was switched off, so the agents stopped.");
        });
      }
      const space = new Workspace(join(opts.folder, "factory", row.org_id, row.id));
      const call: AgentCall = {
        signal: context.signal,
        modelFor: (agent) => context.meter(opts.modelFor(agent), agent.name),
      };
      try {
        await step(row, space, call, context);
      } catch (error) {
        context.signal.throwIfAborted();
        // A person reads these words, so only ones written for them go through.
        if (!(error instanceof AgentFailed || error instanceof ModelRefused)) throw error;
        await context.finish({ status: "failed", error: error.message }, async (tx) => {
          await stuck(tx, row.id, error.message);
        });
      }
    },
    async failed(tx, job) {
      await stuck(tx, job.ref, "Something went wrong on the server, so it stopped. Try again.");
    },
  };
}

/** Saves what a step did and queues the next, unless the build was stopped meanwhile. */
const save = (
  row: BuildRow,
  context: JobContext,
  next: boolean,
  work: (tx: Db) => Promise<unknown>,
) =>
  context.finish({ status: "done" }, async (tx) => {
    const { rows } = await tx.query(
      "SELECT 1 FROM factory_builds WHERE id = $1 AND status = 'working' FOR UPDATE",
      [row.id],
    );
    if (!rows.length) return;
    await work(tx);
    if (next) await enqueue(tx, { orgId: row.org_id, kind: FACTORY_STEP, ref: row.id });
  });
const log = (tx: Db, row: BuildRow, action: string, detail: object, byId: string | null = null) =>
  tx.query(
    "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
    [byId, row.org_id, action, JSON.stringify({ build: row.id, design: row.design_id, ...detail })],
  );
const keepTry = (
  tx: Db,
  id: string,
  n: number,
  { commit, passed, gates, diff, notes, tests, used }: Omit<Attempt, "touches">,
) =>
  tx.query(
    "INSERT INTO factory_tries (build_id, n, commit_sha, passed, found) VALUES ($1, $2, $3, $4, $5)",
    [
      id,
      n,
      commit,
      passed,
      secret(JSON.stringify({ gates, diff, notes, tests, used } satisfies Found)),
    ],
  );

async function step(row: BuildRow, space: Workspace, call: AgentCall, context: JobContext) {
  const { db } = context;
  const spec = JSON.parse(row.spec) as Spec;
  if (!(await stillSigned(db, row))) {
    return save(row, context, false, (tx) =>
      tx.query("UPDATE factory_builds SET status = 'stuck', problem = $2 WHERE id = $1", [
        row.id,
        secret(
          "The signed design has changed since this build started. Stop it and start a new one.",
        ),
      ]),
    );
  }
  const issues = await issuesOf(db, row.id);
  if (!issues.length) return plan(row, spec, space, call, context);
  const next = issues.find(({ status }) => status !== "merged");
  if (next?.status === "passed") return mergeIssue(row, next, space, context);
  if (next) return build(row, spec, issues, next, space, call, context);
  return row.approved_by
    ? release(row, spec, space, context)
    : check(row, spec, issues, space, call, context);
}

async function plan(
  row: BuildRow,
  spec: Spec,
  space: Workspace,
  call: AgentCall,
  context: JobContext,
) {
  const run = await planBuild(spec, call);
  if (!run.ok) throw new AgentFailed(`The planner couldn't finish: ${run.problem}`);
  context.signal.throwIfAborted();
  await space.start(spec);
  await save(row, context, true, async (tx) => {
    await tx.query("UPDATE factory_builds SET planned = $2 WHERE id = $1", [
      row.id,
      secret(run.answer.summary),
    ]);
    for (const [i, issue] of run.answer.issues.entries()) {
      await tx.query("INSERT INTO factory_issues (build_id, n, issue) VALUES ($1, $2, $3)", [
        ...[row.id, i + 1],
        secret(JSON.stringify(issue)),
      ]);
    }
    await log(tx, row, "factory.plan", { agent: run.agent, issues: run.answer.issues.length });
  });
}

async function build(
  row: BuildRow,
  spec: Spec,
  issues: readonly IssueRow[],
  at: IssueRow,
  space: Workspace,
  call: AgentCall,
  context: JobContext,
) {
  const issue = JSON.parse(at.issue) as PlannedIssue;
  const last = (await triesOf(context.db, row.id)).filter(({ n }) => n === at.n).at(-1);
  const before = last && {
    gates: last.passed ? [] : (JSON.parse(last.found) as Found).gates,
    said: at.said,
  };
  const done = issues
    .filter(({ status }) => status === "merged")
    .flatMap((each) => (JSON.parse(each.issue) as PlannedIssue).musts);
  const attempt = await tryIssue(
    space,
    { spec, n: at.n, issue, done, before: before ?? null },
    call,
  );
  context.signal.throwIfAborted();
  const tries = at.tries + 1;
  const why = [...(tries > 2 ? [TWICE] : []), ...attempt.touches.map((each) => WHY[each])].join(
    " ",
  );
  await save(row, context, attempt.passed ? !why : tries < MOST_TRIES, async (tx) => {
    await keepTry(tx, row.id, at.n, attempt);
    await tx.query(
      `UPDATE factory_issues SET tries = $3, commit_sha = $4, why = $5, status = $6,
              said = CASE WHEN $6 = 'todo' THEN said END WHERE build_id = $1 AND n = $2`,
      [
        ...[row.id, at.n, tries, attempt.commit, why || null],
        attempt.passed ? (why ? "look" : "passed") : "todo",
      ],
    );
    if (attempt.passed && why) {
      await tx.query("UPDATE factory_builds SET status = 'look' WHERE id = $1", [row.id]);
    } else if (!attempt.passed && tries >= MOST_TRIES) {
      // Its next go starts the count again, because a person said so.
      await tx.query("UPDATE factory_issues SET tries = 0 WHERE build_id = $1 AND n = $2", [
        ...[row.id, at.n],
      ]);
      await tx.query("UPDATE factory_builds SET status = 'stuck', problem = $2 WHERE id = $1", [
        row.id,
        secret(
          `The agents tried "${issue.title}" ${String(tries)} times, and a gate still stops it.`,
        ),
      ]);
    }
    await log(tx, row, "factory.try", {
      ...{ issue: at.n, try: tries, commit: attempt.commit, passed: attempt.passed },
      failed: attempt.gates.filter(({ passed }) => !passed).map(({ gate }) => gate),
    });
  });
}

async function mergeIssue(row: BuildRow, at: IssueRow, space: Workspace, context: JobContext) {
  const { title } = JSON.parse(at.issue) as PlannedIssue;
  const commit = at.commit_sha ?? "";
  // Git does nothing when it's merged already, so a restart here is safe.
  await space.merge(BUILD, commit, `Merge issue ${String(at.n)}: ${title}`);
  await save(row, context, true, async (tx) => {
    await tx.query("UPDATE factory_issues SET status = 'merged' WHERE build_id = $1 AND n = $2", [
      ...[row.id, at.n],
    ]);
    await log(tx, row, "factory.merge", { issue: at.n, commit });
  });
}

/** Every gate on the whole app. Passed, it's put to a person with the evidence. */
async function check(
  row: BuildRow,
  spec: Spec,
  issues: readonly IssueRow[],
  space: Workspace,
  call: AgentCall,
  context: JobContext,
) {
  const found = await checkRelease(space, spec, call);
  const parts = found.passed ? await partsList(space.folder, context.signal) : null;
  const before = await triesOf(context.db, row.id);
  const { rows: signed } = await context.db.query<{ by: string; on: Date }>(
    `SELECT p.name AS by, d.decided_at AS on FROM decision_records d JOIN people p ON p.id = d.decided_by WHERE d.id = $1`,
    [row.decision_id],
  );
  const pack: Evidence = {
    ...{ app: spec.name, design: `${row.design_id}, decision ${row.decision_id}` },
    signed: {
      by: signed[0]?.by ?? "unknown",
      on: signed[0] ? new Date(signed[0].on).toISOString().slice(0, 10) : "unknown",
    },
    ...{ intent: fingerprint(spec.intent), spec: fingerprint(spec.spec) },
    ...{ commit: found.commit, checkedAt: new Date().toISOString(), startedBy: row.starter },
    changes: issues.map((each) => ({
      n: each.n,
      title: (JSON.parse(each.issue) as PlannedIssue).title,
      tries: before.filter(({ n }) => n === each.n).length,
      commit: each.commit_sha ?? "",
      readBy: each.read_by,
      why: each.why ? [each.why] : [],
    })),
    history: await space.history(BUILD),
    musts: mustsShown(spec.musts, found.tests),
    ...{ tests: found.tests, gates: found.gates, parts, approved: null },
    used: [
      ...before.flatMap((each): Used[] => (JSON.parse(each.found) as Found).used),
      ...found.used,
    ],
  };
  context.signal.throwIfAborted();
  const fixes = before.filter(({ n, passed }) => n === 0 && !passed).length;
  const goes = !found.passed && fixes < MOST_FIXES;
  await save(row, context, goes, async (tx) => {
    await keepTry(tx, row.id, 0, found);
    if (found.passed) {
      const text = JSON.stringify(pack);
      await tx.query(
        `UPDATE factory_builds SET status = 'approval', checked_commit = $2, pack = $3, pack_sha256 = $4,
                parts = $5 WHERE id = $1`,
        [row.id, found.commit, secret(text), sha256(text), secret(parts)],
      );
    } else if (goes) {
      await addFix(tx, row.id, `A gate stopped the whole app:\n\n${problemText(found.gates)}`);
    } else {
      await tx.query("UPDATE factory_builds SET status = 'stuck', problem = $2 WHERE id = $1", [
        row.id,
        secret("The whole app still doesn't pass every gate. Read what the last check found."),
      ]);
    }
    await log(tx, row, "factory.check", { commit: found.commit, passed: found.passed });
  });
}

/** Merges the approved commit, and nothing else, then puts its tests on the request. */
async function release(row: BuildRow, spec: Spec, space: Workspace, context: JobContext) {
  const { approved_by: byId, approver, approved_at: at, checked_commit: commit } = row;
  if (!byId || !approver || !at || !commit || !row.pack)
    throw new Error(`${row.id} isn't approved`);
  const merged = await space.merge(
    MAIN,
    commit,
    `Release ${row.id}\n\nApproved-by: ${approver}`,
    FACTORY,
  );
  const pack: Evidence = {
    ...(JSON.parse(row.pack) as Evidence),
    approved: { by: approver, at: new Date(at).toISOString(), commit },
  };
  const text = JSON.stringify(pack);
  const sum = sha256(text);
  await save(row, context, false, async (tx) => {
    await tx.query(
      `UPDATE factory_builds SET status = 'released', ended_at = now(), ended_by = $2, released_commit = $3,
              pack = $4, pack_sha256 = $5 WHERE id = $1`,
      [row.id, byId, merged, secret(text), sum],
    );
    for (const { n } of spec.musts) {
      const names = pack.tests.filter(({ name }) => name.startsWith(`Must ${String(n)}:`));
      const says = `${row.id}, at commit ${commit.slice(0, 12)}. ${names.map(({ name }) => name).join("; ")}`;
      await tx.query(
        `INSERT INTO requirement_links (request_id, n, org_id, test, test_by, passed, tested_at)
         VALUES ($1, $2, $3, $4, $5, true, now())
         ON CONFLICT (request_id, n) DO UPDATE SET test = $4, test_by = $5, passed = true,
           tested_at = now(), at = now()`,
        [row.request_id, n, row.org_id, secret(says.slice(0, 2000)), row.lead_id ?? row.started_by],
      );
    }
    await log(tx, row, "factory.release", {
      decision: row.decision_id,
      commit: merged,
      sha256: sum,
    });
  });
  // The sponsor's turn comes next, unless a condition is still open.
  const lead = await findWorker(context.db, row.lead_id ?? row.started_by).catch(() => null);
  if (lead)
    await requests(context.db)
      .tellResults(lead, row.request_id)
      .catch(() => undefined);
}
