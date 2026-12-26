import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import { type Answers, earlyCheck, type IdeaPage, type ReviewSize } from "./early-check.ts";
import { inventory } from "./inventory.ts";
import { can, signs, type Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";

// Ideas (docs/ideas.md): someone types one, answers three questions and gets a page. They use what's
// already there, or send it to an architect, who corrects it and signs. A signed page never changes.

export const IDEA_RESULTS = ["go-ahead", "use-existing", "not-now"] as const;
export type IdeaResult = (typeof IDEA_RESULTS)[number];
export type IdeaStatus = "open" | "reused" | "sent" | "signed";

export interface IdeaSummary {
  id: string;
  words: string;
  status: IdeaStatus;
  result: IdeaResult | null;
  by: string;
  at: string;
  /** Theirs, so they can change it and can't sign it. */
  own: boolean;
}
export interface Idea extends IdeaSummary {
  answers: Answers;
  page: IdeaPage;
  rulesVersion: number;
  decided: { by: string; at: string; reasons: string; sha256: string } | null;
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
  decided_by_name: string | null;
  decided_at: Date | null;
  sha256: string | null;
}

const iso = (at: Date) => new Date(at).toISOString();
const summary = (row: Row, worker: Worker): IdeaSummary => ({
  ...{ id: row.id, words: row.words, status: row.status, result: row.result },
  ...{ by: row.asked_by_name, at: iso(row.asked_at), own: row.asked_by === worker.id },
});
const whole = (row: Row, worker: Worker): Idea => ({
  ...summary(row, worker),
  ...{ answers: row.answers, page: row.page, rulesVersion: row.rules_version },
  decided:
    row.decided_by_name && row.decided_at
      ? {
          ...{ by: row.decided_by_name, at: iso(row.decided_at) },
          ...{ reasons: row.reasons ?? "", sha256: row.sha256 ?? "" },
        }
      : null,
});

export function ideas(db: Db) {
  /**
   * The ideas this person may see: their own, everything that's left its author for a reviewer, and
   * what's been given the go-ahead for whoever could design it.
   */
  const seen = async (from: Db, worker: Worker, id?: string): Promise<Row[]> => {
    const { rows } = await from.query<Row>(
      `SELECT i.*, a.name AS asked_by_name, d.name AS decided_by_name
         FROM ideas i JOIN people a ON a.id = i.asked_by LEFT JOIN people d ON d.id = i.decided_by
        WHERE i.org_id = $1 AND ($3::text IS NULL OR i.id = $3)
          AND (i.asked_by = $2 OR ($4 AND i.status <> 'open')
            OR ($5 AND i.result = 'go-ahead'))
        ORDER BY i.asked_at DESC, i.id DESC`,
      [worker.orgId, worker.id, id ?? null, signs(worker), can(worker.roles, "designs.submit")],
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

    /** They'll use what's there, or an architect has it next. */
    async finish(worker: Worker, id: string, to: "reused" | "sent"): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (!row.page.path) throw new DesignRefused("not-ready", "Answer the questions first.");
        await tx.query("UPDATE ideas SET status = $2 WHERE id = $1", [id, to]);
        await audit(tx, worker, to === "sent" ? "idea.send" : "idea.reuse", { idea: id });
      });
    },

    /** Signs the page with the architect's corrections. What they took out is kept in the record. */
    async sign(
      worker: Worker,
      id: string,
      by: { result: IdeaResult; reasons: string; takeOut: string[]; review: ReviewSize },
    ): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await take(tx, worker, id, "sent");
        if (row.asked_by === worker.id) {
          throw new DesignRefused("own-design", "Someone else has to sign your own idea.");
        }
        const { path } = row.page;
        if (!path) throw new DesignRefused("not-ready", "This page isn't finished.");
        const keep = (each: { id: string }) => !by.takeOut.includes(each.id);
        const page: IdeaPage = {
          reuse: row.page.reuse.filter(keep),
          rules: row.page.rules.filter(keep),
          path: {
            ...path,
            review: by.review,
            why: by.review === path.review ? path.why : [`${worker.name} changed this.`],
            steps: path.steps.map((step) => ({
              ...step,
              does: step.does.replace(`a ${path.review} design`, `a ${by.review} design`),
            })),
          },
        };
        const at = new Date().toISOString();
        const issued = JSON.stringify({
          ...{ id, words: row.words, answers: row.answers, rulesVersion: row.rules_version },
          ...{ page, drafted: row.page, result: by.result },
          signature: { by: { id: worker.id, name: worker.name }, at, reasons: by.reasons },
        });
        await tx.query(
          `UPDATE ideas SET status = 'signed', page = $2, result = $3, reasons = $4,
                  decided_by = $5, decided_at = $6, issued = $7, sha256 = $8 WHERE id = $1`,
          [
            ...[id, secretJson(page), by.result, secret(by.reasons), worker.id, at],
            ...[secret(issued), sha256(issued)],
          ],
        );
        await audit(tx, worker, "idea.sign", {
          ...{ idea: id, result: by.result, sha256: sha256(issued) },
        });
      });
    },
  };
}
