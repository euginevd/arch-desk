import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import { type Answers, earlyCheck, type IdeaPage } from "./early-check.ts";
import { inventory } from "./inventory.ts";
import { can, CAN, type Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";

// Ideas (docs/ideas.md): someone types one, answers three questions and gets a page. They use what's
// already there, or send it to their sponsor, who backs it or doesn't. That's the gate out of
// Initiate, and a decided page never changes.

export const IDEA_RESULTS = ["go-ahead", "use-existing", "not-now"] as const;
export type IdeaResult = (typeof IDEA_RESULTS)[number];
export type IdeaStatus = "open" | "reused" | "sent" | "decided";

export interface IdeaSummary {
  id: string;
  words: string;
  status: IdeaStatus;
  result: IdeaResult | null;
  by: string;
  at: string;
  own: boolean;
  sponsor: string | null;
  /** It was sent to this person, and they haven't decided. */
  waits: boolean;
}
export interface Idea extends IdeaSummary {
  answers: Answers;
  page: IdeaPage;
  rulesVersion: number;
  decided: { at: string; reasons: string } | null;
}

interface Row {
  id: string;
  status: IdeaStatus;
  words: string;
  answers: Answers;
  page: IdeaPage;
  rules_version: number;
  asked_by: string;
  asked_by_name: string;
  asked_at: Date;
  result: IdeaResult | null;
  reasons: string | null;
  sponsor_id: string | null;
  sponsor_name: string | null;
  decided_at: Date | null;
}

const iso = (at: Date) => new Date(at).toISOString();
const summary = (row: Row, worker: Worker): IdeaSummary => ({
  ...{ id: row.id, words: row.words, status: row.status, result: row.result },
  ...{ by: row.asked_by_name, at: iso(row.asked_at), own: row.asked_by === worker.id },
  sponsor: row.sponsor_name,
  waits: row.status === "sent" && row.sponsor_id === worker.id,
});
const whole = (row: Row, worker: Worker): Idea => ({
  ...summary(row, worker),
  ...{ answers: row.answers, page: row.page, rulesVersion: row.rules_version },
  decided: row.decided_at ? { at: iso(row.decided_at), reasons: row.reasons ?? "" } : null,
});

export function ideas(db: Db) {
  /** The ideas this person may see: their own, those sent to them, and every one for a lead reviewer. */
  const seen = async (from: Db, worker: Worker, id?: string): Promise<Row[]> => {
    const { rows } = await from.query<Row>(
      `SELECT i.*, a.name AS asked_by_name, s.name AS sponsor_name
         FROM ideas i JOIN people a ON a.id = i.asked_by LEFT JOIN people s ON s.id = i.sponsor_id
        WHERE i.org_id = $1 AND ($3::text IS NULL OR i.id = $3)
          AND (i.asked_by = $2 OR i.sponsor_id = $2 OR ($4 AND i.status <> 'open'))
        ORDER BY i.asked_at DESC, i.id DESC`,
      [worker.orgId, worker.id, id ?? null, can(worker.roles, "audit.read")],
    );
    return rows;
  };
  const audit = (tx: Db, worker: Worker, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [worker.id, worker.orgId, action, JSON.stringify(detail)],
    );
  /** One idea, held until this change is saved. */
  async function take(tx: Db, worker: Worker, id: string, status: IdeaStatus): Promise<Row> {
    await tx.query("SELECT 1 FROM ideas WHERE id = $1 AND org_id = $2 FOR UPDATE", [
      id,
      worker.orgId,
    ]);
    const [row] = await seen(tx, worker, id);
    if (!row) throw new DesignRefused("missing", "No such idea.");
    if (row.status !== status) throw new DesignRefused("decided", "This idea has moved on.");
    return row;
  }
  /** The same, for whoever's idea it is. */
  async function takeOwn(tx: Db, worker: Worker, id: string): Promise<Row> {
    const row = await take(tx, worker, id, "open");
    if (row.asked_by !== worker.id) throw new DesignRefused("not-yours", "This isn't your idea.");
    return row;
  }

  /** Checks an idea against one version of the rules, and the systems that came with it. */
  async function look(from: Db, orgId: string, version: number, words: string, answers: Answers) {
    const [found, list, pages] = await Promise.all([
      rules(from).version(orgId, version),
      inventory(from).load(orgId, version),
      rules(from).pages(orgId, version),
    ]);
    return earlyCheck(words, answers, {
      ...{ systems: list.systems, pages: pages ?? [], rules: found?.rules ?? [] },
    });
  }

  return {
    list: async (worker: Worker) => (await seen(db, worker)).map((row) => summary(row, worker)),
    async open(worker: Worker, id: string): Promise<Idea | null> {
      const [row] = await seen(db, worker, id);
      return row ? whole(row, worker) : null;
    },

    async start(worker: Worker, words: string): Promise<string> {
      const version = (await rules(db).inUse(worker.orgId))?.version.version;
      if (!version) {
        throw new DesignRefused("not-ready", "There are no published rules to check it against.");
      }
      const page = await look(db, worker.orgId, version, words, {});
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO ideas (org_id, rules_version, words, page, asked_by)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [worker.orgId, version, secret(words), secretJson(page), worker.id],
        );
        const id = rows[0]?.id ?? "";
        await audit(tx, worker, "idea.check", { idea: id });
        return id;
      });
    },

    async answer(worker: Worker, id: string, answers: Answers): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        const all = { ...row.answers, ...answers };
        const page = await look(tx, worker.orgId, row.rules_version, row.words, all);
        await tx.query("UPDATE ideas SET answers = $2::jsonb, page = $3 WHERE id = $1", [
          id,
          JSON.stringify(all),
          secretJson(page),
        ]);
      });
    },

    /** Everyone who can back this person's idea. */
    async sponsors(worker: Worker): Promise<{ id: string; name: string }[]> {
      const { rows } = await db.query<{ id: string; name: string }>(
        `SELECT p.id, p.name FROM people p JOIN person_roles r ON r.person_id = p.id
          WHERE r.org_id = $1 AND r.role = ANY($2) AND p.id <> $3
          GROUP BY p.id ORDER BY p.name, p.id`,
        [worker.orgId, CAN["ideas.back"], worker.id],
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
        await tx.query("UPDATE ideas SET status = 'sent', sponsor_id = $2 WHERE id = $1", [
          id,
          sponsor,
        ]);
        await audit(tx, worker, "idea.send", { idea: id, sponsor });
      });
    },

    /** They'll use what's already there, so it goes no further. */
    async reuse(worker: Worker, id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        await tx.query("UPDATE ideas SET status = 'reused' WHERE id = $1", [id]);
        await audit(tx, worker, "idea.reuse", { idea: id });
      });
    },

    /** The sponsor's answer. Only the one it was sent to can give it. */
    async decide(
      worker: Worker,
      id: string,
      by: { result: IdeaResult; reasons: string },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id, "sent");
        if (row.sponsor_id !== worker.id) {
          throw new DesignRefused("not-yours", "This was sent to someone else.");
        }
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{ id, words: row.words, answers: row.answers, rulesVersion: row.rules_version },
          ...{ askedBy: { id: row.asked_by, name: row.asked_by_name }, page: row.page },
          ...{ result: by.result, reasons: by.reasons },
          sponsor: { id: worker.id, name: worker.name },
          at,
        });
        await tx.query(
          `UPDATE ideas SET status = 'decided', result = $2, reasons = $3, decided_at = $4,
                  issued = $5, sha256 = $6 WHERE id = $1`,
          [id, by.result, secret(by.reasons), at, secret(issued), sha256(issued)],
        );
        await audit(tx, worker, "idea.decide", {
          ...{ idea: id, result: by.result, sha256: sha256(issued) },
        });
      });
    },
  };
}
