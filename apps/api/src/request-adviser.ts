import { madeUp } from "@arch-desk/checks";
import {
  type Agent,
  agentCalled,
  type LanguageModel,
  ModelRefused,
  runAgent,
} from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";
import type { JobHandler } from "./loop.ts";
import { theySaid, WorthSchema } from "./request-helper.ts";
import { REQUEST_ADVICE, REQUEST_RESULTS, requests, type WorkRequest } from "./requests.ts";
import { secretJson } from "./vault.ts";
import { findWorker } from "./workers.ts";

// Suggests an answer to the sponsor of a request (docs/requests.md), in the engine. It reads the page the
// sponsor reads, and has no tools. It decides nothing: the sponsor picks an answer and gives their own
// reason. Without a model, or when it fails, the page just has no suggestion on it.

export const REQUEST_ADVISER = "request-adviser";
export { REQUEST_ADVICE };

export const requestAdviser = (): Agent => agentCalled(REQUEST_ADVISER);

const MEANS = {
  "go-ahead": "It goes on to a business case. No money is spent yet",
  "use-existing": "Something here already does the job",
  "not-now": "It stops here",
} as const;

/** A number or a name has to be on the page already, or the sponsor would be reading a made-up one. */
export const adviceSchema = (page: string, said: readonly string[] = []) =>
  z
    .strictObject({
      suggests: z.enum(REQUEST_RESULTS),
      why: z.string().trim().min(10).max(500),
      ask: z.string().trim().min(5).max(240).nullable(),
      /** What they've since said about how often it comes up, when costs doesn't have it. */
      worth: WorthSchema.nullish(),
    })
    .superRefine((advice, c) => {
      for (const from of advice.worth?.from ?? []) {
        if (theySaid(said, from)) continue;
        c.addIssue({
          ...{ code: "custom", path: ["worth"] },
          message: `They never said "${from}". Copy their words exactly, or use null`,
        });
      }
      const made = madeUp(`${advice.why} ${advice.ask ?? ""}`, page);
      if (made.length) {
        c.addIssue({
          ...{ code: "custom", path: ["why"] },
          message: `The page doesn't say ${made.join(" or ")}. Use only what's there`,
        });
      }
    });

/** Suggests an answer to one request. The evaluation asks it here too, so it scores the same thing. */
export function askToAdvise(
  request: Pick<
    WorkRequest,
    "title" | "words" | "facts" | "kind" | "answers" | "costs" | "page" | "notes" | "by" | "joined"
  >,
  { model, signal }: { model: LanguageModel; signal?: AbortSignal },
) {
  const { title, words, facts, kind, answers, costs, page, notes } = request;
  const input = {
    request: {
      title,
      words,
      alsoSaid: facts,
      kind,
      from: request.by,
      alsoNeededBy: request.joined,
    },
    answers,
    // Written as a person would, so a figure it copies is one code finds on the page.
    costs:
      (costs && {
        comesUp: `${costs.times.toLocaleString("en-AU")} a ${costs.per}`,
        minutesEach: costs.minutes,
        hoursAYear: costs.hoursAYear.toLocaleString("en-AU"),
        fullTimePeople: Math.round(costs.people),
        dollarsAYear: costs.dollarsAYear?.toLocaleString("en-AU") ?? "They didn't say",
      }) ??
      "They didn't say how often it comes up or how long it takes.",
    page,
    messages: notes.map((each) => ({ by: each.by, words: each.words })),
    results: MEANS,
  };
  return runAgent({
    ...{ agent: requestAdviser(), input, model, signal },
    output: adviceSchema(
      JSON.stringify(input),
      // Only what whoever asked said. A figure in the sponsor's question isn't an answer.
      notes.flatMap(({ by, words: said }) => (by === request.by ? [said] : [])),
    ),
  });
}

export function requestAdvises(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string) =>
    tx.query(
      `UPDATE requests SET advice_status = 'failed'
        WHERE id = $1 AND status = 'sent' AND advice_status = 'waiting'`,
      [id],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<{ sponsor_id: string }>(
        `SELECT sponsor_id FROM requests
          WHERE id = $1 AND org_id = $2 AND status = 'sent' AND advice_status = 'waiting'`,
        [job.ref, job.orgId],
      );
      const failed = (error: string) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await fail(tx, job.ref);
        });
      // It reads as the sponsor does, so it can't be told more than they can see.
      const sponsor = rows[0] && (await findWorker(db, rows[0].sponsor_id));
      const request = sponsor && (await requests(db).open(sponsor, job.ref));
      if (!request) {
        await failed("The request has moved on.");
        return;
      }
      const agent = requestAdviser();
      let run;
      try {
        run = await askToAdvise(request, {
          ...{ model: context.meter(opts.modelFor(agent), agent.name), signal: context.signal },
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await failed(error.message);
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        await failed(run.problem);
        return;
      }
      const { answer, agent: by, model } = run;
      const { worth, ...advice } = answer;
      const { times, per, minutes, hourly } = worth ?? {};
      await context.finish({ status: "done" }, async (tx) => {
        await tx.query(
          `UPDATE requests SET advice = $2, advice_status = 'done', worth = COALESCE(worth, $3)
            WHERE id = $1 AND status = 'sent'`,
          [
            job.ref,
            secretJson({ ...advice, by, model }),
            secretJson(worth ? { times, per, minutes, hourly } : undefined),
          ],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
