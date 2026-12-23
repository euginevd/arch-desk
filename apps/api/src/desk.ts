import { z } from "zod";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import { secret } from "./vault.ts";
import type { DeskAnswer } from "./desk-answer.ts";
import type { DeskStep } from "./desk-tools.ts";
import { DesignRefused } from "./designs.ts";
import { cancel, engineStatus, enqueue } from "./jobs.ts";

// Ask the desk: each person's own questions and what the assistant answered (docs/experience.md
// 2.6). A question is a job, because only the engine has the model's key. Every query here names
// the person, so another person's gets the same answer as one that isn't there.

/** The job that answers one question. Its ref is the question's id. */
export const DESK_QUESTION = "desk-question";
/** Questions one person can ask in any 24 hours, so nobody runs up the bill. */
export const MAX_A_DAY = 50;
/** Conversations the panel offers to open again. */
const PAST = 5;

const NO_MODEL =
  "Ask the desk can't answer yet, because no engine with a model is running. Ask an administrator to start one.";
const NO_BUDGET =
  "This month's AI budget is used up, so Ask the desk can't answer until next month.";
const NO_MORE = `You've asked ${String(MAX_A_DAY)} questions in the last day, which is the most. Try again tomorrow.`;
export const COULD_NOT = "I couldn't answer that one. Try again, or ask it another way.";

export interface DeskTurn {
  id: string;
  question: string;
  status: "waiting" | "answered" | "failed" | "stopped";
  /** What it has looked up so far, in order. */
  steps: DeskStep[];
  answer: DeskAnswer | null;
  /** Why there's no answer, in plain words. */
  problem: string | null;
  /** What came of the card in the answer. */
  action: "waiting" | "done" | "cancelled" | null;
  askedAt: string;
  /** How long it took, once it's over. */
  seconds: number | null;
}

export interface DeskConversation {
  id: string;
  turns: DeskTurn[];
}

export interface Desk {
  /** Whether it can answer now, or why not. */
  asking: { open: boolean; says: string | null };
  /** The person's last conversations, by their first question. */
  past: { id: string; title: string; at: string }[];
}

/** Who's asking. Always from the session. */
export interface Asker {
  orgId: string;
  personId: string;
}

export interface TurnRow {
  id: string;
  conversation_id: string;
  org_id: string;
  person_id: string;
  question: string;
  page: string | null;
  status: DeskTurn["status"];
  steps: DeskStep[];
  answer: DeskAnswer | null;
  problem: string | null;
  action: DeskTurn["action"];
  asked_at: Date;
  ended_at: Date | null;
}

const toTurn = (row: TurnRow): DeskTurn => ({
  id: row.id,
  question: row.question,
  status: row.status,
  steps: row.steps,
  answer: row.answer,
  problem: row.problem,
  action: row.action,
  askedAt: new Date(row.asked_at).toISOString(),
  seconds:
    row.ended_at &&
    Math.max(0, new Date(row.ended_at).getTime() - new Date(row.asked_at).getTime()) / 1000,
});

const isId = (id: string) => z.uuid().safeParse(id).success;
const missing = () => new DesignRefused("missing", "No such question.");

export function desk(db: Db, terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING) {
  async function conversation(from: Db, who: Asker, id: string): Promise<DeskConversation | null> {
    if (!isId(id)) return null;
    const { rows } = await from.query<TurnRow>(
      `SELECT * FROM desk_questions
        WHERE conversation_id = $1 AND org_id = $2 AND person_id = $3 ORDER BY asked_at, id`,
      [id, who.orgId, who.personId],
    );
    return rows.length ? { id, turns: rows.map(toTurn) } : null;
  }

  /** One of the person's own questions, held until the transaction ends. */
  async function own(tx: Db, who: Asker, id: string): Promise<TurnRow> {
    const { rows } = isId(id)
      ? await tx.query<TurnRow>(
          "SELECT * FROM desk_questions WHERE id = $1 AND org_id = $2 AND person_id = $3 FOR UPDATE",
          [id, who.orgId, who.personId],
        )
      : { rows: [] };
    if (!rows[0]) throw missing();
    return rows[0];
  }

  async function open(tx: Db, who: Asker, id: string): Promise<DeskConversation> {
    const found = await conversation(tx, who, id);
    if (!found) throw missing();
    return found;
  }

  /** Lets go of a question that's still being answered. What it used so far is still counted. */
  async function letGo(tx: Db, id: string): Promise<void> {
    await cancel(tx, { kind: DESK_QUESTION, ref: id });
    await tx.query(
      "UPDATE desk_questions SET status = 'stopped', ended_at = now() WHERE id = $1 AND status = 'waiting'",
      [id],
    );
  }

  /** Why nobody can ask now, or null. It names no amounts: those are the administrator's. */
  async function shut(orgId: string): Promise<DesignRefused | null> {
    const { running, hasModel } = await engineStatus(db);
    if (!running || !hasModel) return new DesignRefused("no-engine", NO_MODEL);
    const stop = await terms.stop(orgId);
    if (stop) return new DesignRefused("not-ready", stop);
    return (await budgetOf(db, orgId)).state === "reached"
      ? new DesignRefused("not-ready", NO_BUDGET)
      : null;
  }

  return {
    /** What the panel opens with. */
    async start(who: Asker): Promise<Desk> {
      const [why, { rows }] = await Promise.all([
        shut(who.orgId),
        db.query<{ id: string; title: string; at: Date }>(
          `SELECT c.id, f.question AS title, c.created_at AS at
             FROM desk_conversations c
             JOIN LATERAL (SELECT question FROM desk_questions q WHERE q.conversation_id = c.id
                            ORDER BY q.asked_at, q.id LIMIT 1) f ON true
            WHERE c.org_id = $1 AND c.person_id = $2
            ORDER BY c.created_at DESC, c.id LIMIT $3`,
          [who.orgId, who.personId, PAST],
        ),
      ]);
      return {
        asking: { open: !why, says: why?.message ?? null },
        past: rows.map(({ id, title, at }) => ({ id, title, at: new Date(at).toISOString() })),
      };
    },

    conversation: (who: Asker, id: string) => conversation(db, who, id),

    /** Saves a question and queues it. One at a time: a new one lets go of the one before. */
    async ask(
      who: Asker,
      input: { question: string; conversation?: string; page: string | null },
    ): Promise<DeskConversation> {
      const why = await shut(who.orgId);
      if (why) throw why;
      return db.transaction(async (tx) => {
        // Held, so two questions at once can't both slip under the limit.
        await tx.query("SELECT 1 FROM people WHERE id = $1 FOR NO KEY UPDATE", [who.personId]);
        const { rows: asked } = await tx.query<{ n: number; waiting: string[] }>(
          `SELECT count(*) FILTER (WHERE asked_at > now() - interval '1 day')::int AS n,
                  coalesce(jsonb_agg(id) FILTER (WHERE status = 'waiting'), '[]') AS waiting
             FROM desk_questions WHERE org_id = $1 AND person_id = $2`,
          [who.orgId, who.personId],
        );
        if ((asked[0]?.n ?? 0) >= MAX_A_DAY) throw new DesignRefused("too-many", NO_MORE);
        for (const id of asked[0]?.waiting ?? []) await letGo(tx, id);

        let at = input.conversation;
        if (at === undefined) {
          const { rows } = await tx.query<{ id: string }>(
            "INSERT INTO desk_conversations (org_id, person_id) VALUES ($1, $2) RETURNING id",
            [who.orgId, who.personId],
          );
          at = rows[0]?.id ?? "";
        } else {
          await open(tx, who, at);
          // Moving on leaves a card behind, so it can't be confirmed later by mistake.
          await tx.query(
            `UPDATE desk_questions SET action = 'cancelled'
              WHERE conversation_id = $1 AND action = 'waiting'`,
            [at],
          );
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          `INSERT INTO desk_questions (conversation_id, org_id, person_id, question, page, asked_at)
           VALUES ($1, $2, $3, $4, $5, clock_timestamp()) RETURNING id`,
          [at, who.orgId, who.personId, secret(input.question), input.page],
        );
        const id = saved[0]?.id;
        if (!id) throw new Error("The question wasn't saved");
        await enqueue(tx, { orgId: who.orgId, kind: DESK_QUESTION, ref: id });
        // That it was asked, never what was asked.
        await tx.query(
          "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'desk.ask', $3::jsonb)",
          [who.personId, who.orgId, JSON.stringify({ question: id })],
        );
        return open(tx, who, at);
      });
    },

    /** Stops an answer that's still coming. */
    stop: (who: Asker, id: string): Promise<DeskConversation> =>
      db.transaction(async (tx) => {
        const row = await own(tx, who, id);
        await letGo(tx, id);
        return open(tx, who, row.conversation_id);
      }),

    /**
     * Notes what came of a card, for the person's own history. It does nothing else: the action
     * itself went through its ordinary route, which has the record of it.
     */
    settle: (who: Asker, id: string, outcome: "done" | "cancelled"): Promise<DeskConversation> =>
      db.transaction(async (tx) => {
        const row = await own(tx, who, id);
        await tx.query(
          "UPDATE desk_questions SET action = $2 WHERE id = $1 AND action = 'waiting'",
          [id, outcome],
        );
        return open(tx, who, row.conversation_id);
      }),
  };
}
