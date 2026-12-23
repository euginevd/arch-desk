import {
  ARCHITECTS,
  type AskAbout,
  askable,
  askAboutFinding,
  type Architect,
  type ReviewedDesign,
  type Score,
  SCORES,
} from "@arch-desk/architecture";
import { type Agent, type LanguageModel, type ModelChoice, ModelRefused } from "@arch-desk/engine";
import { FindingSchema } from "@arch-desk/schemas";
import { z } from "zod";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import { secret } from "./vault.ts";
import { DesignRefused, designs, TEXT_GONE } from "./designs.ts";
import { engineStatus, enqueue } from "./jobs.ts";
import { traceOf } from "./log.ts";
import type { JobHandler } from "./loop.ts";
import { modelChoice } from "./model-choice.ts";
import { modelTests } from "./model-tests.ts";
import { rules } from "./rules.ts";

// Questions to an agent about a finding (docs/experience.md 3). The model key is with the engine,
// so each question is a job. The job writes one row, its answer, and can reach nothing else.

/** The job that answers one question. Its ref is the question's id. */
export const FINDING_QUESTION = "finding-question";
/** Questions each finding can have, so nobody runs up the bill on one. */
export const MAX_QUESTIONS = 10;
export const NO_ENGINE =
  "No engine with a model is running, so no agent can answer. Ask an administrator to start one.";
const COULD_NOT = "The agent couldn't answer this one. Try again, or ask it another way.";

export interface Question {
  id: string;
  findingId: string;
  about: AskAbout;
  /** The person's own words, or null. */
  question: string | null;
  /** The agent asked, such as "security-architect". */
  agent: string;
  status: "waiting" | "answered" | "failed";
  answer: string | null;
  /** Why there's no answer, in plain words. */
  problem: string | null;
  /** The agent and version that answered. */
  answeredBy: string | null;
  askedBy: string;
  askedAt: string;
  endedAt: string | null;
}

interface QuestionRow {
  id: string;
  org_id: string;
  review_id: string;
  finding_id: string;
  about: AskAbout;
  question: string | null;
  agent: string;
  status: Question["status"];
  answer: string | null;
  problem: string | null;
  answered_by: string | null;
  by: string;
  asked_at: Date;
  ended_at: Date | null;
}
const QUESTION = `
  SELECT q.*, p.name AS by FROM finding_questions q JOIN people p ON p.id = q.asked_by`;
const toQuestion = (row: QuestionRow): Question => ({
  id: row.id,
  findingId: row.finding_id,
  about: row.about,
  question: row.question,
  agent: row.agent,
  status: row.status,
  answer: row.answer,
  problem: row.problem,
  answeredBy: row.answered_by,
  askedBy: row.by,
  askedAt: new Date(row.asked_at).toISOString(),
  endedAt: row.ended_at ? new Date(row.ended_at).toISOString() : null,
});

export function questions(db: Db, terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING) {
  return {
    /** Every question on a finding, oldest first. */
    async list(orgId: string, reviewId: string, findingId: string): Promise<Question[]> {
      const { rows } = await db.query<QuestionRow>(
        `${QUESTION} WHERE q.org_id = $1 AND q.review_id = $2 AND q.finding_id = $3
          ORDER BY q.asked_at, q.id`,
        [orgId, reviewId, findingId],
      );
      return rows.map(toQuestion);
    },

    /** Saves a question and queues it for the engine. */
    async ask(
      orgId: string,
      at: { reviewId: string; findingId: string },
      input: { about: AskAbout; question: string | null; agent?: Architect; byId: string },
    ): Promise<Question> {
      const { running, hasModel } = await engineStatus(db);
      if (!running || !hasModel) throw new DesignRefused("no-engine", NO_ENGINE);
      const stop = await terms.stop(orgId);
      if (stop) throw new DesignRefused("not-ready", stop);
      if ((await budgetOf(db, orgId)).state === "reached") {
        throw new DesignRefused(
          "not-ready",
          "This month's AI budget is used up, so agents can't answer until next month.",
        );
      }
      return db.transaction(async (tx) => {
        // Held, so two questions at once can't both slip under the limit.
        const { rows: found } = await tx.query<{
          body: unknown;
          design_id: string;
          gone: boolean;
        }>(
          `SELECT f.body, r.design_id, v.text_deleted_at IS NOT NULL AS gone FROM design_reviews r
             JOIN design_versions v ON v.design_id = r.design_id AND v.version = r.design_version
             JOIN design_findings f ON f.review_id = r.id
            WHERE r.org_id = $1 AND r.id = $2 AND f.id = $3 FOR NO KEY UPDATE OF r`,
          [orgId, at.reviewId, at.findingId],
        );
        if (!found[0]) throw new DesignRefused("missing", "No such finding.");
        if (found[0].gone) throw new DesignRefused("not-ready", TEXT_GONE);
        const raised = askable(FindingSchema.parse(found[0].body));
        const agent = input.agent ?? raised[0];
        if (!agent || !raised.includes(agent)) {
          throw new DesignRefused("wrong", "Ask an architect that raised this finding.");
        }
        const { rows: asked } = await tx.query<{ all: number; waiting: number }>(
          `SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
             FROM finding_questions WHERE review_id = $1 AND finding_id = $2`,
          [at.reviewId, at.findingId],
        );
        if (asked[0]?.waiting) {
          throw new DesignRefused("not-ready", "An agent is still answering the last question.");
        }
        if ((asked[0]?.all ?? 0) >= MAX_QUESTIONS) {
          throw new DesignRefused(
            "too-many",
            `This finding has had its ${String(MAX_QUESTIONS)} questions. Talk to the named architect about it.`,
          );
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          `INSERT INTO finding_questions
             (org_id, review_id, finding_id, about, question, agent, asked_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [
            orgId,
            at.reviewId,
            at.findingId,
            input.about,
            secret(input.question),
            agent,
            input.byId,
          ],
        );
        const id = saved[0]?.id ?? "";
        const traceId = (await traceOf(tx, orgId, found[0].design_id))?.trace;
        await enqueue(tx, { orgId, kind: FINDING_QUESTION, ref: id, traceId });
        await tx.query(
          "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, 'finding.ask', $3::jsonb)",
          [
            input.byId,
            orgId,
            JSON.stringify({
              design: found[0].design_id,
              review: at.reviewId,
              finding: at.findingId,
              question: id,
            }),
          ],
        );
        const { rows } = await tx.query<QuestionRow>(`${QUESTION} WHERE q.id = $1`, [id]);
        if (!rows[0]) throw new Error("The question wasn't saved");
        return toQuestion(rows[0]);
      });
    },
  };
}

const AgentSchema = z.enum(ARCHITECTS);

/** Answers one question. A question isn't worth a second try, so a failure is only recorded. */
export function questionAnswerer(opts: {
  modelsFor: (choice: ModelChoice, scores: readonly Score[]) => (agent: Agent) => LanguageModel;
}): JobHandler {
  const fail = (tx: Db, id: string, tokens = 0) =>
    tx.query(
      `UPDATE finding_questions SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
        WHERE id = $1 AND status = 'waiting'`,
      [id, COULD_NOT, tokens],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<QuestionRow>(
        `${QUESTION} WHERE q.org_id = $1 AND q.id = $2`,
        [job.orgId, job.ref],
      );
      const asked = rows[0];
      if (asked?.status !== "waiting") return;
      const store = designs(db);
      const review = await store.review(job.orgId, asked.review_id);
      if (!review) throw new Error(`Question ${job.ref} has lost its review`);
      const [at, used, found, choice, scores] = await Promise.all([
        store.version(job.orgId, review.designId, review.version),
        rules(db).version(job.orgId, review.rules.version ?? 0),
        store.findings(review.id),
        modelChoice(db, job.orgId),
        modelTests(db).scores(job.orgId),
      ]);
      const finding = found.find((each) => each.id === asked.finding_id);
      if (!at || !finding) throw new Error(`Question ${job.ref} has lost its finding`);
      let run: Awaited<ReturnType<typeof askAboutFinding>>;
      try {
        run = await askAboutFinding({
          name: AgentSchema.parse(asked.agent),
          about: asked.about,
          question: asked.question,
          finding,
          rule: used?.rules.find((rule) => rule.id === finding.rule) ?? null,
          design: { ...at, id: at.design.id, name: at.design.name } as ReviewedDesign,
          modelFor: (agent) =>
            context.meter(opts.modelsFor(choice, [...SCORES, ...scores])(agent), agent.name),
          signal: context.signal,
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await context.finish({ status: "failed", error: error.message }, async (tx) => {
          await fail(tx, job.ref);
        });
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        const { problem, tokens } = run;
        await context.finish({ status: "failed", error: problem }, async (tx) => {
          await fail(tx, job.ref, tokens.total);
        });
        return;
      }
      const { answer, agent, model, tokens } = run;
      await context.finish({ status: "done" }, async (tx) => {
        await tx.query(
          `UPDATE finding_questions
              SET status = 'answered', answer = $2, answered_by = $3, model = $4, tokens = $5,
                  ended_at = now()
            WHERE id = $1 AND status = 'waiting'`,
          [job.ref, secret(answer), agent, model, tokens.total],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
