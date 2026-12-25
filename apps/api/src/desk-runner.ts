import { type Agent, type LanguageModel, ModelRefused, runAgent } from "@arch-desk/engine";
import type { Db } from "./db.ts";
import { secretJson } from "./vault.ts";
import { answerSchema, composeAnswer, Seen } from "./desk-answer.ts";
import { deskAssistant } from "./desk-agent.ts";
import { COULD_NOT, type TurnRow } from "./desk.ts";
import { type DeskStep, deskTools } from "./desk-tools.ts";
import type { JobHandler } from "./loop.ts";
import { splitPasted } from "./pasted.ts";
import { ROLE_WORDS } from "./roles.ts";
import { findWorker } from "./workers.ts";

// Answers one question to the desk, in the engine. Whose question it is comes from the row their
// session saved. The model reads through desk-tools.ts, and what it hands over is checked by
// desk-answer.ts before it's saved.

/** The person asked, and has since lost their role. */
class Gone extends Error {}

/** How many of the last answers in a conversation it's reminded of. */
const EARLIER = 4;

/** Such as 23 December 2026, where the desk is. */
const today = () =>
  new Intl.DateTimeFormat("en-AU", { dateStyle: "full", timeZone: "Australia/Sydney" }).format(
    new Date(),
  );

/** What was asked and answered before, short. */
async function earlier(db: Db, asked: TurnRow) {
  const { rows } = await db.query<TurnRow>(
    `SELECT * FROM desk_questions
      WHERE conversation_id = $1 AND person_id = $2 AND status = 'answered' AND asked_at < $3
      ORDER BY asked_at DESC LIMIT $4`,
    [asked.conversation_id, asked.person_id, asked.asked_at, EARLIER],
  );
  return rows.reverse().map(({ question, answer }) => ({
    question: splitPasted(question).own,
    answer: [answer?.headline, ...(answer?.points ?? []).map((point) => point.text)].join(" "),
  }));
}

/** A question isn't worth a second try, so a failure is only recorded. */
export function deskAnswerer(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string, tokens = 0) =>
    tx.query(
      `UPDATE desk_questions SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
        WHERE id = $1 AND status = 'waiting'`,
      [id, COULD_NOT, tokens],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<TurnRow>(
        "SELECT * FROM desk_questions WHERE org_id = $1 AND id = $2",
        [job.orgId, job.ref],
      );
      const asked = rows[0];
      if (asked?.status !== "waiting") return;
      const failed = (error: string, tokens = 0) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await fail(tx, job.ref, tokens);
        });

      const who = async () => {
        const worker = await findWorker(db, asked.person_id);
        if (worker?.orgId !== job.orgId) throw new Gone("The person no longer has a role here.");
        return worker;
      };
      // After a crash it starts again from the top, so its steps do too.
      const steps: DeskStep[] = [];
      const onStep = async (step?: DeskStep) => {
        if (step) steps.push(step);
        await db.query("UPDATE desk_questions SET steps = $2::jsonb WHERE id = $1", [
          asked.id,
          secretJson(steps),
        ]);
      };
      await onStep();

      const seen = new Seen();
      const agent = deskAssistant();
      // An older version, held by the install, doesn't read the second part, so it gets it whole.
      const { own, pasted } = agent.reads.includes("pasted")
        ? splitPasted(asked.question)
        : { own: asked.question, pasted: "" };
      let run;
      try {
        const { roles, teams } = await who();
        run = await runAgent({
          agent,
          model: context.meter(opts.modelFor(agent), agent.name),
          signal: context.signal,
          tools: deskTools({ db, seen, who, onStep }),
          input: {
            question: own || "Nothing of their own. They only pasted something.",
            pasted: pasted || "Nothing.",
            earlier: await earlier(db, asked),
            page: asked.page ?? "home",
            person: {
              roles: roles.map((role) => ROLE_WORDS[role].name),
              projectTeams: teams.map((team) => team.name),
            },
            today: today(),
          },
          output: answerSchema(seen),
        });
      } catch (error) {
        if (!(error instanceof ModelRefused || error instanceof Gone)) throw error;
        await failed(error.message);
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        await failed(run.problem, run.tokens.total);
        return;
      }
      const answer = composeAnswer(run.answer, seen);
      const { agent: by, model, tokens } = run;
      await context.finish({ status: "done" }, async (tx) => {
        await tx.query(
          `UPDATE desk_questions
              SET status = 'answered', answer = $2::jsonb, action = $3, answered_by = $4,
                  model = $5, tokens = $6, ended_at = now()
            WHERE id = $1 AND status = 'waiting'`,
          [asked.id, secretJson(answer), answer.action ? "waiting" : null, by, model, tokens.total],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
