import type { z } from "zod";
import { type ApprovalSchema, APPROVALS, type ApprovalStep, OWN_WORD } from "./approvals.ts";
import type { Db } from "./db.ts";
import { sectionsFrom } from "./design-start.ts";
import { releaseHeld } from "./factory-hold.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import { drafts } from "./drafts.ts";
import { managesProjects, peopleWith } from "./delivery.ts";
import { emails } from "./emails.ts";
import {
  couldDesign,
  couldRecord,
  editsThem,
  type RequestStatus,
  requirementsOf,
  type Row,
  type WorkRequest,
} from "./requests.ts";
import { missingIn, type Requirements } from "./requirements.ts";
import type { Worker } from "./roles.ts";
import { secret, secretJson } from "./vault.ts";

// From a signed business case to a design (docs/requests.md): the approvals people write down, the
// business requirements, and the draft a solution architect starts from everything before it.

/** The steps each person writes down, so one can only put right what's theirs. */
const GROUPS: readonly (readonly ApprovalStep[])[] = [
  ["board", "money"],
  ["team", "plan", "release"],
];
const mayFix = (step: ApprovalStep, next: ApprovalStep) =>
  APPROVALS.indexOf(step) < APPROVALS.indexOf(next) &&
  GROUPS.some((group) => group.includes(step) && group.includes(next));

/** An AI system also needs its own signed go, where that's switched on. */
async function checkGoLive(tx: Db, worker: Worker, row: Row): Promise<void> {
  // Switching one off doesn't need it.
  if (row.kind === "retire") return;
  if (!worker.features.includes("assurance-team") || !row.design_id) return;
  const { rows } = await tx.query<{ ai: boolean; go: boolean }>(
    `SELECT d.ai_system AS ai, EXISTS (
              SELECT 1 FROM decision_records r JOIN reviews v ON v.id = r.go_live_review_id
               WHERE r.design_id = d.id AND r.kind = 'go-live' AND r.status = 'signed'
                 AND v.signoff->>'result' IN ('go', 'go-with-conditions')) AS go
       FROM designs d WHERE d.id = $1`,
    [row.design_id],
  );
  if (rows[0]?.ai && !rows[0].go) {
    throw new DesignRefused("not-ready", "It's an AI system, so its go-live decision comes first.");
  }
}

const chosenIn = ({ casePage: page }: WorkRequest): string | null => {
  const option = page && page.pick !== null ? page.options[page.pick] : undefined;
  return option && option.kind !== "nothing" && option.name ? option.name : null;
};

export function requirements({
  db,
  take,
  audit,
}: {
  db: Db;
  /** One request, held until this change is saved. */
  take: (tx: Db, worker: Worker, id: string, status: RequestStatus) => Promise<Row>;
  audit: (tx: Db, worker: Worker, action: string, detail: object) => Promise<unknown>;
}) {
  const takeBacked = (tx: Db, worker: Worker, id: string) => take(tx, worker, id, "decided");
  return {
    /** Writes down what the board or whoever approves the money said. Nothing is approved here. */
    async recordApproval(
      worker: Worker,
      id: string,
      { step, agreed, who, note }: z.infer<typeof ApprovalSchema>,
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        const next = couldRecord(row, worker);
        if (!next) throw new DesignRefused("not-yours", "You can't record this one.");
        // One that's been written down can be put right. The next ones wait for it.
        if (step !== next && !mayFix(step, next)) {
          throw new DesignRefused("not-ready", "Something else comes first.");
        }
        // What's their own word is under their own name.
        const said = OWN_WORD.has(step) ? worker.name : who;
        if (!said) throw new DesignRefused("not-ready", "Say who agreed.");
        if (step === "live" && !agreed) {
          throw new DesignRefused(
            "not-ready",
            row.kind === "retire" ? "Say when it's off." : "Say when it's live.",
          );
        }
        if (step === "live") await checkGoLive(tx, worker, row);
        // Saying the results need a fix is always allowed.
        if (step === "live" || (step === "results" && agreed)) {
          const held = await releaseHeld(tx, worker.orgId, id);
          if (held) throw new DesignRefused("not-ready", held);
        }
        await tx.query(
          `INSERT INTO request_approvals (request_id, org_id, step, agreed, who, note, by_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, worker.orgId, step, agreed, secret(said), secret(note || null), worker.id],
        );
        await audit(tx, worker, "request.approval", { request: id, step, agreed });
        if (!agreed) return;
        const tell = emails(tx);
        const { orgId } = worker;
        if (step === "money" && managesProjects(row, worker)) {
          await tell.projectReady(
            orgId,
            id,
            await peopleWith(tx, orgId, "project_manager"),
            worker.id,
          );
        } else if (
          (step === "money" || step === "release") &&
          worker.features.includes("architecture-team")
        ) {
          await tell.designReady(orgId, id, await peopleWith(tx, orgId, "project_team"), worker.id);
        } else if (step === "live") {
          const to = [
            row.asked_by,
            row.sponsor_id,
            row.writer_id,
            row.manager_id,
            row.architect_id,
          ];
          await tell.wentLive(
            orgId,
            id,
            to.flatMap((each) => each ?? []),
            worker.id,
            row.kind === "retire",
          );
        }
      });
    },

    /** Only the parts that were sent change, so two people writing at once don't undo each other. */
    async saveRequirements(worker: Worker, id: string, some: Partial<Requirements>): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (!editsThem(row, worker)) {
          throw new DesignRefused("not-yours", "You can't change these now.");
        }
        await tx.query("UPDATE business_requirements SET page = $2 WHERE request_id = $1", [
          id,
          secretJson({ ...requirementsOf(row), ...some }),
        ]);
      });
    },

    /** Locks them, once its writer or the architect says they're finished. */
    async finishRequirements(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (!editsThem(row, worker)) {
          throw new DesignRefused("not-yours", "You can't finish these.");
        }
        if (!row.architect_id) {
          throw new DesignRefused("not-ready", "A solution architect has to pick it up first.");
        }
        const page = requirementsOf(row);
        const missing = missingIn(page);
        if (missing.length) throw new DesignRefused("not-ready", `${missing.join(". ")}.`);
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{ request: id, page, writer: { id: row.writer_id, name: row.writer_name } },
          architect: { id: row.architect_id, name: row.architect_name },
          finishedBy: { id: worker.id, name: worker.name },
          at,
        });
        await tx.query(
          `UPDATE business_requirements SET page = $2, finished_at = $3, issued = $4, sha256 = $5
            WHERE request_id = $1`,
          [id, secretJson(page), at, secret(issued), sha256(issued)],
        );
        await audit(tx, worker, "requirements.finish", { request: id, sha256: sha256(issued) });
      });
    },

    async pickUp(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        if (!couldDesign(await takeBacked(tx, worker, id), worker)) {
          throw new DesignRefused("not-yours", "Someone else is designing this one.");
        }
        await tx.query(
          `UPDATE business_requirements SET architect_id = $2, picked_at = now()
            WHERE request_id = $1`,
          [id, worker.id],
        );
        await audit(tx, worker, "request.design", { request: id });
      });
    },

    /** Starts the design, with what's already known in it. The draft's id, and once only. */
    async startDesign(
      worker: Worker,
      id: string,
      whole: (tx: Db) => Promise<WorkRequest | null>,
    ): Promise<string> {
      return db.transaction(async (tx) => {
        const row = await takeBacked(tx, worker, id);
        if (row.architect_id !== worker.id) {
          throw new DesignRefused("not-yours", "Someone else is designing this one.");
        }
        if (row.design_id) throw new DesignRefused("decided", "The design has been sent already.");
        if (row.draft_id) return row.draft_id;
        if (!row.finished_at) {
          throw new DesignRefused("not-ready", "Finish the business requirements first.");
        }
        const [team] = worker.teams;
        if (!team) throw new DesignRefused("not-ready", "You're not on a team yet.");
        const request = await whole(tx);
        if (!request) throw new DesignRefused("missing", "No such request.");
        const words = [request.title, request.words, ...request.page.reuse.map(({ name }) => name)];
        const draft = await drafts(tx).start(
          worker,
          {
            // It's named after what was chosen. The request's own name says what's wrong today, or
            // which system it retires.
            name: (
              (request.kind === "retire" ? request.title : chosenIn(request)) ??
              request.title ??
              request.words
            ).slice(0, 120),
            teamId: team.id,
            aiSystem: /\b(ai|assistants?|chat ?bots?|copilot|machine learning)\b/i.test(
              words.join(" "),
            ),
            designId: null,
          },
          {
            ...{ body: "", files: [], pictures: false, unseen: [], buried: [], marking: null },
            sections: sectionsFrom(request),
          },
        );
        await tx.query("UPDATE business_requirements SET draft_id = $2 WHERE request_id = $1", [
          id,
          draft,
        ]);
        await audit(tx, worker, "request.draft", { request: id });
        return draft;
      });
    },
  };
}
