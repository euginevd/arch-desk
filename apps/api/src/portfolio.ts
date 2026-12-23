import type { PlanInput } from "@arch-desk/portfolio";
import {
  type PlanDraft,
  type PortfolioPlan,
  PortfolioPlanSchema,
  type RulesVersion,
  type System,
  type Task,
} from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import { inventory } from "./inventory.ts";
import { enqueue, latest, resume } from "./jobs.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";
import { today } from "./today.ts";

// The portfolio plans (docs/planners.md): an architect asks for one, the planners draft it, and a
// named architect signs it or sends it back. A signed plan never changes. The next one that's signed
// takes its place, and the two link to each other.

/** The job that makes one plan. Its ref is the plan's id. */
export const PORTFOLIO_PLAN = "portfolio-plan";

export type PlanStatus =
  "queued" | "running" | "stopped" | "draft" | "sent-back" | "signed" | "superseded";

/** What the planners were given, as it was when someone asked. */
interface Given {
  rules: RulesVersion;
  systems: System[];
  problems: string[];
  today: string;
  /** Why earlier plans were sent back. */
  past: string[];
}

export interface Plan {
  id: string;
  orgId: string;
  status: PlanStatus;
  given: Given;
  tasks: Task[];
  /** Why it stopped. */
  gaps: string[];
  /** Null until the planners have drafted it. */
  draft: PlanDraft | null;
  askedBy: string;
  askedAt: string;
  decided: { by: string; at: string; reasons: string } | null;
  replaces: string | null;
  replacedBy: string | null;
}

/** One plan in the history, without its words. */
export interface PlanSummary {
  id: string;
  status: PlanStatus;
  askedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

interface Row {
  id: string;
  org_id: string;
  status: PlanStatus;
  given: Given;
  tasks: Task[];
  gaps: string[];
  body: { draft: PlanDraft; models: string[] } | null;
  agents: string[];
  issued: string | null;
  asked_by_name: string;
  asked_at: Date;
  decided_by_name: string | null;
  decided_at: Date | null;
  reasons: string | null;
  replaces: string | null;
  replaced_by: string | null;
}

const PLAN = `SELECT p.*, a.name AS asked_by_name, d.name AS decided_by_name
                FROM portfolio_plans p
                JOIN people a ON a.id = p.asked_by
                LEFT JOIN people d ON d.id = p.decided_by`;

const unique = (items: string[]) => [...new Set(items)];
const iso = (at: Date) => new Date(at).toISOString();

function toPlan(row: Row): Plan {
  return {
    id: row.id,
    orgId: row.org_id,
    status: row.status,
    given: row.given,
    tasks: row.tasks,
    gaps: row.gaps,
    draft: row.body?.draft ?? null,
    askedBy: row.asked_by_name,
    askedAt: iso(row.asked_at),
    decided:
      row.decided_by_name && row.decided_at
        ? { by: row.decided_by_name, at: iso(row.decided_at), reasons: row.reasons ?? "" }
        : null,
    replaces: row.replaces,
    replacedBy: row.replaced_by,
  };
}

async function plansOf(db: Db, orgId: string): Promise<PlanSummary[]> {
  const { rows } = await db.query<{
    id: string;
    status: PlanStatus;
    asked_at: Date;
    by: string | null;
    decided_at: Date | null;
  }>(
    `SELECT p.id, p.status, p.asked_at, d.name AS by, p.decided_at
       FROM portfolio_plans p LEFT JOIN people d ON d.id = p.decided_by
      WHERE p.org_id = $1 ORDER BY p.asked_at DESC, p.id DESC`,
    [orgId],
  );
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    askedAt: iso(row.asked_at),
    decidedBy: row.by,
    decidedAt: row.decided_at && iso(row.decided_at),
  }));
}

export function portfolio(db: Db) {
  const one = async (from: Db, orgId: string, id: string): Promise<Row | null> => {
    const { rows } = await from.query<Row>(`${PLAN} WHERE p.org_id = $1 AND p.id = $2`, [
      orgId,
      id,
    ]);
    return rows[0] ?? null;
  };
  const audit = (tx: Db, byId: string, orgId: string, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [byId, orgId, action, JSON.stringify(detail)],
    );

  /** The draft, held until this change is saved, so two people can't both decide it. */
  async function takeDraft(tx: Db, orgId: string, id: string): Promise<Row> {
    await tx.query("SELECT 1 FROM portfolio_plans WHERE id = $1 FOR UPDATE", [id]);
    const row = await one(tx, orgId, id);
    if (!row) throw new DesignRefused("missing", "No such plan.");
    if (row.status !== "draft") {
      throw new DesignRefused(
        row.decided_at ? "decided" : "not-ready",
        row.decided_at
          ? `${id} is already ${row.status.replace("-", " ")}.`
          : `${id} isn't drafted yet.`,
      );
    }
    return row;
  }

  /** The whole plan as a record, checked against its format. */
  const compose = (row: Row, over: Partial<PortfolioPlan> = {}) =>
    PortfolioPlanSchema.safeParse({
      ...row.body?.draft,
      id: row.id,
      status: "draft",
      systems: row.given.systems,
      versions: { rules: row.given.rules, agents: row.agents, models: row.body?.models ?? [] },
      signature: null,
      replaces: row.replaces,
      replacedBy: null,
      ...over,
    });

  return {
    /**
     * Gathers the list and queues a plan (docs/planners.md 2, step 1). What the planners get is kept
     * with it, so a design signed meanwhile can't change a plan half way through.
     */
    ask: (orgId: string, byId: string): Promise<string> =>
      db.transaction(async (tx) => {
        await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
        const { rows: open } = await tx.query<{ id: string; status: PlanStatus }>(
          `SELECT id, status FROM portfolio_plans
            WHERE org_id = $1 AND status IN ('queued', 'running', 'draft')`,
          [orgId],
        );
        if (open[0]) {
          const { id, status } = open[0];
          throw new DesignRefused(
            "changed",
            status === "draft"
              ? `${id} is waiting for a decision. Sign it or send it back first.`
              : `The planners are already working on ${id}.`,
          );
        }
        const inUse = await rules(tx).inUse(orgId);
        if (!inUse?.version.version) {
          throw new DesignRefused(
            "not-ready",
            "Publish the rules first. The list comes with them.",
          );
        }
        const { systems, problems } = await inventory(tx).load(orgId, inUse.version.version);
        if (!systems.some((each) => each.lifecycle !== "retired")) {
          throw new DesignRefused("not-ready", "There are no systems in the list to plan for.");
        }
        const { rows: sent } = await tx.query<{ id: string; reasons: string }>(
          `SELECT id, reasons FROM portfolio_plans
            WHERE org_id = $1 AND status = 'sent-back' ORDER BY decided_at DESC LIMIT 3`,
          [orgId],
        );
        const given: Given = {
          rules: inUse.version,
          systems,
          problems,
          today: today(),
          past: sent.map((each) => `${each.id} was sent back. ${each.reasons}`),
        };
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO portfolio_plans (org_id, rules_version, given, asked_by)
           VALUES ($1, $2, $3::jsonb, $4) RETURNING id`,
          [orgId, inUse.version.version, secretJson(given), byId],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The plan wasn't saved");
        await enqueue(tx, { orgId, kind: PORTFOLIO_PLAN, ref: id });
        await audit(tx, byId, orgId, "plan.ask", { plan: id, systems: systems.length });
        return id;
      }),

    /** Tells a plan that stopped to go on, from the last step it saved. */
    carryOn: (orgId: string, id: string, byId: string): Promise<void> =>
      db.transaction(async (tx) => {
        await tx.query("SELECT 1 FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
        const row = await one(tx, orgId, id);
        if (!row) throw new DesignRefused("missing", "No such plan.");
        const newest = (await plansOf(tx, orgId))[0]?.id;
        const job = await latest(tx, { kind: PORTFOLIO_PLAN, ref: id });
        if (row.status !== "stopped" || newest !== id || !job || !(await resume(tx, job.id))) {
          throw new DesignRefused("decided", `${id} hasn't stopped, or there's a newer plan.`);
        }
        await tx.query(
          "UPDATE portfolio_plans SET status = 'queued', gaps = '[]'::jsonb WHERE id = $1",
          [id],
        );
        await audit(tx, byId, orgId, "plan.carry-on", { plan: id });
      }),

    async plan(orgId: string, id: string): Promise<Plan | null> {
      const row = await one(db, orgId, id);
      return row && toPlan(row);
    },

    /** Every plan, newest first. */
    list: (orgId: string): Promise<PlanSummary[]> => plansOf(db, orgId),

    /** Saves how far the planners are, or why they stopped. */
    async progress(
      id: string,
      change: { status?: "running" | "stopped"; tasks?: Task[]; gaps?: string[] },
    ): Promise<void> {
      await db.query(
        `UPDATE portfolio_plans SET status = COALESCE($2, status),
                tasks = COALESCE($3::jsonb, tasks), gaps = COALESCE($4::jsonb, gaps)
          WHERE id = $1`,
        [id, change.status ?? null, secretJson(change.tasks), secretJson(change.gaps)],
      );
    },

    /** Saves the draft, once it's whole, for a named architect. */
    draft: (orgId: string, id: string, draft: PlanDraft, tasks: Task[]): Promise<void> =>
      db.transaction(async (tx) => {
        await tx.query(
          `UPDATE portfolio_plans
              SET status = 'draft', body = $2::jsonb, tasks = $3::jsonb, gaps = '[]'::jsonb,
                  agents = $4::text[]
            WHERE id = $1`,
          [
            id,
            secretJson({ draft, models: unique(tasks.map((task) => task.model)) }),
            secretJson(tasks),
            unique(tasks.map((task) => task.agent)),
          ],
        );
        const row = await one(tx, orgId, id);
        const read = row && compose(row);
        // The format is checked before anyone sees it.
        if (!read?.success) throw new Error(`Plan ${id} isn't whole`, { cause: read?.error });
      }),

    sendBack: (orgId: string, id: string, by: { byId: string; reasons: string }): Promise<void> =>
      db.transaction(async (tx) => {
        await takeDraft(tx, orgId, id);
        await tx.query(
          `UPDATE portfolio_plans
              SET status = 'sent-back', decided_by = $2, decided_at = now(), reasons = $3
            WHERE id = $1`,
          [id, by.byId, secret(by.reasons)],
        );
        await audit(tx, by.byId, orgId, "plan.send-back", { plan: id });
      }),

    /** Signs the draft as it stands, and locks it. The signed plan before it becomes superseded. */
    sign: (
      orgId: string,
      id: string,
      by: { byId: string; byName: string; reasons: string },
    ): Promise<void> =>
      db.transaction(async (tx) => {
        const row = await takeDraft(tx, orgId, id);
        const { rows: old } = await tx.query<{ id: string }>(
          "SELECT id FROM portfolio_plans WHERE org_id = $1 AND status = 'signed' FOR UPDATE",
          [orgId],
        );
        const replaces = old[0]?.id ?? null;
        const now = new Date().toISOString();
        const signed = compose(row, {
          status: "signed",
          replaces,
          signature: { by: { id: by.byId, name: by.byName }, at: now, reasons: by.reasons },
        });
        if (!signed.success) {
          throw new DesignRefused(
            "wrong",
            signed.error.issues[0]?.message ?? "The plan isn't whole.",
          );
        }
        if (replaces) {
          await tx.query(
            "UPDATE portfolio_plans SET status = 'superseded', replaced_by = $2 WHERE id = $1",
            [replaces, id],
          );
        }
        const issued = JSON.stringify(signed.data);
        await tx.query(
          `UPDATE portfolio_plans
              SET status = 'signed', issued = $2, sha256 = $3, decided_by = $4, decided_at = $5,
                  reasons = $6, replaces = $7
            WHERE id = $1`,
          [id, secret(issued), sha256(issued), by.byId, now, secret(by.reasons), replaces],
        );
        await audit(tx, by.byId, orgId, "plan.sign", {
          plan: id,
          sha256: sha256(issued),
          replaces,
        });
      }),
  };
}

/** What the planners are handed, with the rules of the version the list came with. */
export async function planInput(db: Db, plan: Plan): Promise<PlanInput> {
  const { rules: from, systems, problems, today, past } = plan.given;
  const version = await rules(db).version(plan.orgId, from.version ?? 0);
  if (!version) throw new Error(`Plan ${plan.id} has lost its rules`);
  return { systems, problems, today, past, rules: version.rules };
}
