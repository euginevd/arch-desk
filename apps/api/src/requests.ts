import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import {
  type Answers,
  ASKS,
  type CheckPage,
  earlyCheck,
  type Kind,
  type Known,
  type Size,
} from "./early-check.ts";
import { inventory } from "./inventory.ts";
import { can, CAN, type Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";

// Requests (docs/requests.md): someone picks what kind it is, types it, answers three questions and
// gets a page. They use what's already there, or send it to their sponsor, who backs it or doesn't. That's the gate out of
// Initiate, and a decided page never changes.

export const REQUEST_RESULTS = ["go-ahead", "use-existing", "not-now"] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];
export type RequestStatus = "open" | "reused" | "sent" | "decided";

export interface WorkRequestSummary {
  id: string;
  kind: Kind;
  words: string;
  status: RequestStatus;
  result: RequestResult | null;
  by: string;
  at: string;
  own: boolean;
  sponsor: string | null;
  /** Null until the questions are answered. */
  size: Size | null;
  /** It was sent to this person, and they haven't decided. */
  waits: boolean;
}
export interface WorkRequest extends WorkRequestSummary {
  answers: Answers;
  page: CheckPage;
  rulesVersion: number;
  decided: { at: string; reasons: string } | null;
}

interface Row {
  id: string;
  kind: Kind;
  status: RequestStatus;
  words: string;
  answers: Answers;
  page: CheckPage;
  rules_version: number;
  asked_by: string;
  asked_by_name: string;
  asked_at: Date;
  result: RequestResult | null;
  reasons: string | null;
  sponsor_id: string | null;
  sponsor_name: string | null;
  decided_at: Date | null;
}

const iso = (at: Date) => new Date(at).toISOString();
const summary = (row: Row, worker: Worker): WorkRequestSummary => ({
  ...{ id: row.id, kind: row.kind, words: row.words, status: row.status, result: row.result },
  ...{ by: row.asked_by_name, at: iso(row.asked_at), own: row.asked_by === worker.id },
  sponsor: row.sponsor_name,
  size: row.page.path?.size ?? null,
  waits: row.status === "sent" && row.sponsor_id === worker.id,
});
const whole = (row: Row, worker: Worker): WorkRequest => ({
  ...summary(row, worker),
  ...{ answers: row.answers, page: row.page, rulesVersion: row.rules_version },
  decided: row.decided_at ? { at: iso(row.decided_at), reasons: row.reasons ?? "" } : null,
});

export function requests(db: Db) {
  /** The requests this person may see: their own, those sent to them, and every one for a lead reviewer. */
  const seen = async (from: Db, worker: Worker, id?: string): Promise<Row[]> => {
    const { rows } = await from.query<Row>(
      `SELECT r.*, a.name AS asked_by_name, s.name AS sponsor_name
         FROM requests r JOIN people a ON a.id = r.asked_by LEFT JOIN people s ON s.id = r.sponsor_id
        WHERE r.org_id = $1 AND ($3::text IS NULL OR r.id = $3)
          AND (r.asked_by = $2 OR r.sponsor_id = $2 OR ($4 AND r.status <> 'open'))
        ORDER BY r.asked_at DESC, r.id DESC`,
      [worker.orgId, worker.id, id ?? null, can(worker.roles, "audit.read")],
    );
    return rows;
  };
  const audit = (tx: Db, worker: Worker, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [worker.id, worker.orgId, action, JSON.stringify(detail)],
    );
  /** One request, held until this change is saved. */
  async function take(tx: Db, worker: Worker, id: string, status: RequestStatus): Promise<Row> {
    await tx.query("SELECT 1 FROM requests WHERE id = $1 AND org_id = $2 FOR UPDATE", [
      id,
      worker.orgId,
    ]);
    const [row] = await seen(tx, worker, id);
    if (!row) throw new DesignRefused("missing", "No such request.");
    if (row.status !== status) throw new DesignRefused("decided", "This request has moved on.");
    return row;
  }
  /** The same, for whoever's request it is. */
  async function takeOwn(tx: Db, worker: Worker, id: string): Promise<Row> {
    const row = await take(tx, worker, id, "open");
    if (row.asked_by !== worker.id)
      throw new DesignRefused("not-yours", "This isn't your request.");
    return row;
  }

  /** The latest requests in this organisation that have left their author. */
  async function pastOf(from: Db, orgId: string): Promise<Known["past"]> {
    const { rows } = await from.query<Row>(
      `SELECT r.*, a.name AS asked_by_name FROM requests r JOIN people a ON a.id = r.asked_by
        WHERE r.org_id = $1 AND r.status <> 'open' ORDER BY r.asked_at DESC, r.id DESC LIMIT 500`,
      [orgId],
    );
    return rows.map((row) => ({
      ...{ id: row.id, kind: row.kind, words: row.words },
      ...{ by: row.asked_by_name, at: iso(row.asked_at) },
      outcome: row.result ?? (row.status === "reused" ? "reused" : "waiting"),
    }));
  }

  /**
   * Checks a request against one version of the rules, the systems that came with it, and what was
   * asked for before.
   */
  async function look(
    from: Db,
    orgId: string,
    version: number,
    asked: { words: string; kind: Kind },
    answers: Answers,
  ) {
    const [found, list, pages, past] = await Promise.all([
      rules(from).version(orgId, version),
      inventory(from).load(orgId, version),
      rules(from).pages(orgId, version),
      pastOf(from, orgId),
    ]);
    return earlyCheck(asked, answers, {
      ...{ systems: list.systems, pages: pages ?? [], rules: found?.rules ?? [] },
      past,
    });
  }

  return {
    list: async (worker: Worker) => (await seen(db, worker)).map((row) => summary(row, worker)),
    async open(worker: Worker, id: string): Promise<WorkRequest | null> {
      const [row] = await seen(db, worker, id);
      return row ? whole(row, worker) : null;
    },

    async start(worker: Worker, asked: { words: string; kind: Kind }): Promise<string> {
      const version = (await rules(db).inUse(worker.orgId))?.version.version;
      if (!version) {
        throw new DesignRefused("not-ready", "There are no published rules to check it against.");
      }
      const page = await look(db, worker.orgId, version, asked, {});
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO requests (org_id, rules_version, kind, words, page, asked_by)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [worker.orgId, version, asked.kind, secret(asked.words), secretJson(page), worker.id],
        );
        const id = rows[0]?.id ?? "";
        await audit(tx, worker, "request.check", { request: id, kind: asked.kind });
        return id;
      });
    },

    async answer(worker: Worker, id: string, answers: Answers): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (Object.keys(answers).some((key) => !ASKS[row.kind].includes(key as keyof Answers))) {
          throw new DesignRefused("wrong", "That isn't asked for this kind of request.");
        }
        const all = { ...row.answers, ...answers };
        const page = await look(tx, worker.orgId, row.rules_version, row, all);
        await tx.query("UPDATE requests SET answers = $2::jsonb, page = $3 WHERE id = $1", [
          id,
          JSON.stringify(all),
          secretJson(page),
        ]);
      });
    },

    /** Everyone who can back this person's request. */
    async sponsors(worker: Worker): Promise<{ id: string; name: string }[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id
          WHERE r.org_id = $1 AND r.role = ANY($2) AND p.id <> $3
          GROUP BY p.id ORDER BY p.name, p.id`,
        [worker.orgId, CAN["requests.back"], worker.id],
      );
      return rows;
    },

    async send(worker: Worker, id: string, sponsor: string): Promise<void> {
      if (!(await this.sponsors(worker)).some((each) => each.id === sponsor)) {
        throw new DesignRefused("wrong", "Pick someone who can back it.");
      }
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (!row.page.path) throw new DesignRefused("not-ready", "Answer the questions first.");
        // Looked up again, so the sponsor sees how the earlier ones stand now.
        const page = await look(tx, worker.orgId, row.rules_version, row, row.answers);
        await tx.query(
          "UPDATE requests SET status = 'sent', sponsor_id = $2, page = $3 WHERE id = $1",
          [id, sponsor, secretJson(page)],
        );
        await audit(tx, worker, "request.send", { request: id, sponsor });
      });
    },

    /** They'll use what's already there, so it goes no further. */
    async reuse(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        await tx.query("UPDATE requests SET status = 'reused' WHERE id = $1", [id]);
        await audit(tx, worker, "request.reuse", { request: id });
      });
    },

    /** The sponsor's answer. Only the one it was sent to can give it. */
    async decide(
      worker: Worker,
      id: string,
      by: { result: RequestResult; reasons: string },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id, "sent");
        if (row.sponsor_id !== worker.id) {
          throw new DesignRefused("not-yours", "This was sent to someone else.");
        }
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{
            id,
            kind: row.kind,
            words: row.words,
            answers: row.answers,
            rulesVersion: row.rules_version,
          },
          ...{ askedBy: { id: row.asked_by, name: row.asked_by_name }, page: row.page },
          ...{ result: by.result, reasons: by.reasons },
          sponsor: { id: worker.id, name: worker.name },
          at,
        });
        await tx.query(
          `UPDATE requests SET status = 'decided', result = $2, reasons = $3, decided_at = $4,
                  issued = $5, sha256 = $6 WHERE id = $1`,
          [id, by.result, secret(by.reasons), at, secret(issued), sha256(issued)],
        );
        await audit(tx, worker, "request.decide", {
          ...{ request: id, result: by.result, sha256: sha256(issued) },
        });
      });
    },
  };
}
