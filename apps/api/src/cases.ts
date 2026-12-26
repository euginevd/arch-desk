import { blankCase, type CasePage, missingFrom, NOTHING } from "./business-case.ts";
import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import { emails } from "./emails.ts";
import { enqueue } from "./jobs.ts";
import type { RequestStatus, Row } from "./requests.ts";
import { can, type Worker } from "./roles.ts";
import { secret, secretJson } from "./vault.ts";

// The business case for a request its sponsor backed (docs/requests.md). The desk drafts it, a
// analyst or the sponsor writes it, and only the sponsor signs it. The request it's for is
// locked by then, so nothing here changes it.

/** The job that drafts one. Its ref is the request's id. */
export const BUSINESS_CASE = "business-case";

/** They could pick it up: it's in the queue, or they sponsor it. */
export const couldTake = (row: Row, worker: Worker): boolean =>
  row.case_status === "open" &&
  (row.writer_id === null
    ? row.sponsor_id === worker.id || can(worker.roles, "cases.queue")
    : // With analysts switched off, one an analyst had is the sponsor's, so it can't get stuck.
      row.sponsor_id === worker.id &&
      row.writer_id !== worker.id &&
      !worker.features.includes("analyst"));

/** Opens the case for a request that was just backed. With `drafts`, the desk writes the first one. */
export async function openCase(tx: Db, worker: Worker, id: string, drafts: boolean): Promise<void> {
  await tx.query(
    "INSERT INTO business_cases (request_id, org_id, draft_status) VALUES ($1, $2, $3)",
    [id, worker.orgId, drafts ? "waiting" : "failed"],
  );
  await tx.query("INSERT INTO business_requirements (request_id, org_id) VALUES ($1, $2)", [
    id,
    worker.orgId,
  ]);
  if (drafts) await enqueue(tx, { orgId: worker.orgId, kind: BUSINESS_CASE, ref: id });
  if (!worker.features.includes("analyst")) return;
  const { rows } = await tx.query<{ id: string }>(
    `SELECT DISTINCT person_id AS id FROM person_roles
      WHERE org_id = $1 AND role = 'analyst'`,
    [worker.orgId],
  );
  const analysts = rows.map((each) => each.id);
  await emails(tx).caseReady(worker.orgId, id, analysts, worker.id);
}

export function cases({
  db,
  take,
  audit,
}: {
  db: Db;
  /** One request, held until this change is saved. */
  take: (tx: Db, worker: Worker, id: string, status: RequestStatus) => Promise<Row>;
  audit: (tx: Db, worker: Worker, action: string, detail: object) => Promise<unknown>;
}) {
  const takeCase = async (tx: Db, worker: Worker, id: string) => {
    const row = await take(tx, worker, id, "decided");
    if (!row.case_status) throw new DesignRefused("missing", "There's no business case for this.");
    return row;
  };
  /** The same, for whoever is writing it. */
  const takeOwn = async (tx: Db, worker: Worker, id: string) => {
    const row = await takeCase(tx, worker, id);
    if (row.writer_id !== worker.id) {
      throw new DesignRefused("not-yours", "Someone else is writing this one.");
    }
    if (row.case_status !== "open") throw new DesignRefused("decided", "This case has moved on.");
    return row;
  };
  const whole = (row: Row): CasePage => {
    const page = row.case_page ?? blankCase(row.words);
    const missing = missingFrom(page);
    if (missing.length) throw new DesignRefused("not-ready", `${missing.join(". ")}.`);
    return page;
  };

  return {
    async takeCase(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeCase(tx, worker, id);
        if (!couldTake(row, worker)) {
          throw new DesignRefused("not-yours", "Someone else is writing this one.");
        }
        await tx.query("UPDATE business_cases SET writer_id = $2 WHERE request_id = $1", [
          id,
          worker.id,
        ]);
        await audit(tx, worker, "case.take", { request: id });
      });
    },
    /** They put it back, with what they've written so far. */
    async releaseCase(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        await tx.query("UPDATE business_cases SET writer_id = NULL WHERE request_id = $1", [id]);
        await audit(tx, worker, "case.release", { request: id });
      });
    },
    /** Another try, when the desk couldn't draft it and nobody has saved one. */
    async draftCase(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (row.case_draft !== "failed" || row.case_page) {
          throw new DesignRefused("decided", "There's already a draft.");
        }
        await tx.query("UPDATE business_cases SET draft_status = 'waiting' WHERE request_id = $1", [
          id,
        ]);
        await enqueue(tx, { orgId: worker.orgId, kind: BUSINESS_CASE, ref: id });
      });
    },
    async saveCase(worker: Worker, id: string, page: CasePage): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (row.case_draft === "waiting") {
          throw new DesignRefused("not-ready", "The desk is still drafting it.");
        }
        // Doing nothing costs nothing new, whatever was sent.
        const { once, yearly, saves } = NOTHING;
        const options = page.options.map((each) =>
          each.kind === "nothing" ? { ...each, once, yearly, saves } : each,
        );
        await tx.query("UPDATE business_cases SET page = $2 WHERE request_id = $1", [
          id,
          secretJson({ ...page, options }),
        ]);
      });
    },
    async sendCase(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (row.sponsor_id === worker.id) {
          throw new DesignRefused("wrong", "It's yours to sign, so there's nobody to send it to.");
        }
        whole(row);
        await tx.query(
          "UPDATE business_cases SET status = 'sent', returned = false WHERE request_id = $1",
          [id],
        );
        await audit(tx, worker, "case.send", { request: id, sponsor: row.sponsor_id });
        await emails(tx).caseSent(worker.orgId, id, row.sponsor_id ?? "", worker.id);
      });
    },
    /** The sponsor wants something changed first. What they say goes with the messages. */
    async returnCase(worker: Worker, id: string, words: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeCase(tx, worker, id);
        if (row.sponsor_id !== worker.id) {
          throw new DesignRefused("not-yours", "Only its sponsor can send it back.");
        }
        if (row.case_status !== "sent") throw new DesignRefused("decided", "It isn't with you.");
        await tx.query(
          "UPDATE business_cases SET status = 'open', returned = true WHERE request_id = $1",
          [id],
        );
        await tx.query(
          `INSERT INTO request_notes (request_id, org_id, by_id, words, on_case)
           VALUES ($1, $2, $3, $4, true)`,
          [id, worker.orgId, worker.id, secret(words)],
        );
        await audit(tx, worker, "case.return", { request: id });
        await emails(tx).caseReturned(worker.orgId, id, row.writer_id ?? "", worker.id);
      });
    },
    /** Only its sponsor can. One they wrote themselves doesn't have to be sent first. */
    async signCase(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeCase(tx, worker, id);
        if (row.sponsor_id !== worker.id) {
          throw new DesignRefused("not-yours", "Only its sponsor can sign it.");
        }
        const own = row.writer_id === worker.id && row.case_status === "open";
        if (row.case_status !== "sent" && !own) {
          throw new DesignRefused("decided", "It isn't with you.");
        }
        const page = whole(row);
        const { rows: noted } = await tx.query<{ by: string; words: string; at: Date }>(
          `SELECT p.name AS by, n.words, n.at FROM request_notes n JOIN people p ON p.id = n.by_id
            WHERE n.request_id = $1 AND n.on_case ORDER BY n.at, n.id`,
          [id],
        );
        const { rows: drafts } = await tx.query<{ draft: unknown }>(
          "SELECT draft FROM business_cases WHERE request_id = $1",
          [id],
        );
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{ request: id, title: row.title, page },
          // What the desk wrote, so it's clear later what people changed.
          drafted: drafts[0]?.draft ?? null,
          notes: noted.map((each) => ({ ...each, at: new Date(each.at).toISOString() })),
          writer: { id: row.writer_id, name: row.writer_name },
          sponsor: { id: worker.id, name: worker.name },
          at,
        });
        await tx.query(
          `UPDATE business_cases SET status = 'signed', returned = false, signed_at = $2, issued = $3,
                  sha256 = $4 WHERE request_id = $1`,
          [id, at, secret(issued), sha256(issued)],
        );
        await audit(tx, worker, "case.sign", { request: id, sha256: sha256(issued) });
        const { rows: joiners } = await tx.query<{ person_id: string }>(
          "SELECT person_id FROM request_joins WHERE request_id = $1",
          [id],
        );
        const told = [row.asked_by, row.writer_id ?? "", ...joiners.map((each) => each.person_id)];
        await emails(tx).caseSigned(worker.orgId, id, told, worker.id);
      });
    },
  };
}
