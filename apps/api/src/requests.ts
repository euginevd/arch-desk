import type { Db } from "./db.ts";
import { DesignRefused, sha256 } from "./designs.ts";
import {
  type Answers,
  ASKS,
  type CheckPage,
  earlyCheck,
  guessKind,
  type Kind,
  type Known,
  type Size,
} from "./early-check.ts";
import { inventory } from "./inventory.ts";
import { enqueue } from "./jobs.ts";
import { can, CAN, type Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";

// Requests (docs/requests.md): someone says what the problem is, and the desk asks for what's missing
// (request-helper.ts). With no AI model they pick three answers instead. Either way they get a page. They use what's already there, or send it to their sponsor, who backs it or doesn't. That's the gate out of
// Initiate, and a decided page never changes.

export const REQUEST_RESULTS = ["go-ahead", "use-existing", "not-now"] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];
export type RequestStatus = "open" | "reused" | "sent" | "decided";

export interface WorkRequestSummary {
  id: string;
  kind: Kind;
  words: string;
  /** What it's called, once the desk has read it. */
  title: string | null;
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
export interface RequestTurn {
  id: string;
  said: string;
  reply: string | null;
  status: "waiting" | "done" | "failed";
  problem: string | null;
}
export interface WorkRequest extends WorkRequestSummary {
  /** What they and the desk said. Only its author gets it. */
  talk: RequestTurn[];
  /** Who they named to back it, before it's sent. */
  namedSponsor: string | null;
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
  title: string | null;
  named_sponsor: string | null;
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
  title: row.title,
  ...{ by: row.asked_by_name, at: iso(row.asked_at), own: row.asked_by === worker.id },
  sponsor: row.sponsor_name,
  size: row.page.path?.size ?? null,
  waits: row.status === "sent" && row.sponsor_id === worker.id,
});
const whole = (row: Row, worker: Worker, talk: RequestTurn[]): WorkRequest => ({
  ...summary(row, worker),
  ...{ talk, namedSponsor: row.named_sponsor },
  ...{ answers: row.answers, page: row.page, rulesVersion: row.rules_version },
  decided: row.decided_at ? { at: iso(row.decided_at), reasons: row.reasons ?? "" } : null,
});

/** The job that answers one thing said (request-helper.ts). */
export const REQUEST_TURN = "request-turn";
/** The most one request can go back and forth. */
const MAX_TURNS = 30;
/** Everything that says what a request is for. */
const about = ({ title, words }: Pick<Row, "title" | "words">) =>
  [title, words].filter(Boolean).join(". ");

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
  /** Saves something they said, and queues the desk's answer. */
  async function ask(tx: Db, worker: Worker, id: string, said: string): Promise<void> {
    const { rows } = await tx.query<{ id: string }>(
      "INSERT INTO request_turns (request_id, org_id, said) VALUES ($1, $2, $3) RETURNING id",
      [id, worker.orgId, secret(said)],
    );
    await enqueue(tx, { orgId: worker.orgId, kind: REQUEST_TURN, ref: rows[0]?.id ?? "" });
  }
  /** Saves what's known now, and works the page out again from it. */
  async function keep(
    tx: Db,
    worker: Worker,
    row: Row,
    now: Pick<Row, "kind" | "title" | "named_sponsor" | "answers">,
  ): Promise<void> {
    // Another kind can ask for other things, so what it doesn't ask for goes.
    const answers = Object.fromEntries(
      Object.entries(now.answers).filter(([key]) => ASKS[now.kind].includes(key as keyof Answers)),
    );
    const asked = { words: about({ title: now.title, words: row.words }), kind: now.kind };
    const page = await look(tx, worker.orgId, row.rules_version, asked, answers);
    await tx.query(
      `UPDATE requests SET kind = $2, title = $3, named_sponsor = $4, answers = $5::jsonb, page = $6
        WHERE id = $1`,
      [
        ...[row.id, now.kind, secret(now.title), now.named_sponsor],
        ...[JSON.stringify(answers), secretJson(page)],
      ],
    );
  }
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
      ...{ id: row.id, kind: row.kind, words: about(row) },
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
      if (!row) return null;
      if (row.asked_by !== worker.id) return whole(row, worker, []);
      const { rows } = await db.query<RequestTurn>(
        `SELECT id, said, reply, status, problem FROM request_turns
          WHERE request_id = $1 ORDER BY asked_at, id`,
        [id],
      );
      return whole(row, worker, rows);
    },

    /** Starts one from their words. With `talks`, the desk answers them. */
    async start(worker: Worker, words: string, talks: boolean): Promise<string> {
      const asked = { words, kind: guessKind(words) };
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
        await audit(tx, worker, "request.check", { request: id });
        if (talks) await ask(tx, worker, id, words);
        return id;
      });
    },

    async answer(worker: Worker, id: string, answers: Answers): Promise<void> {
      await db.transaction(async (tx) => {
        const row = await takeOwn(tx, worker, id);
        if (Object.keys(answers).some((key) => !ASKS[row.kind].includes(key as keyof Answers))) {
          throw new DesignRefused("wrong", "That isn't asked for this kind of request.");
        }
        await keep(tx, worker, row, { ...row, answers: { ...row.answers, ...answers } });
      });
    },

    /** Something more they said to the desk. */
    async say(worker: Worker, id: string, said: string): Promise<void> {
      await db.transaction(async (tx) => {
        await takeOwn(tx, worker, id);
        const { rows } = await tx.query<{ all: number; waiting: number }>(
          `SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
             FROM request_turns WHERE request_id = $1`,
          [id],
        );
        if (rows[0]?.waiting) throw new DesignRefused("not-ready", "The desk is still answering.");
        if ((rows[0]?.all ?? 0) >= MAX_TURNS) {
          throw new DesignRefused("too-many", "That's as long as one request can go on.");
        }
        await ask(tx, worker, id, said);
      });
    },

    /**
     * Keeps what the desk made of it, in the engine's own transaction. False when the request has
     * moved on, and then nothing changes.
     */
    async heard(
      worker: Worker,
      id: string,
      got: { kind: Kind; title: string; sponsor: string | null; answers: Answers },
    ): Promise<boolean> {
      await db.query("SELECT 1 FROM requests WHERE id = $1 AND org_id = $2 FOR UPDATE", [
        id,
        worker.orgId,
      ]);
      const [row] = await seen(db, worker, id);
      if (row?.status !== "open" || row.asked_by !== worker.id) return false;
      await keep(db, worker, row, {
        ...{ kind: got.kind, title: got.title },
        named_sponsor: got.sponsor ?? row.named_sponsor,
        answers: { ...row.answers, ...got.answers },
      });
      return true;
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
        const asked = { words: about(row), kind: row.kind };
        const page = await look(tx, worker.orgId, row.rules_version, asked, row.answers);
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
            title: row.title,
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
