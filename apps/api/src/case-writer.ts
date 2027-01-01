import { madeUp } from "@arch-desk/checks";
import {
  type Agent,
  agentCalled,
  type LanguageModel,
  ModelRefused,
  runAgent,
} from "@arch-desk/engine";
import { z } from "zod";
import { type CasePage, NOTHING } from "./business-case.ts";
import { BUSINESS_CASE } from "./cases.ts";
import type { Db } from "./db.ts";
import type { JobHandler } from "./loop.ts";
import { requests, type WorkRequest } from "./requests.ts";
import { startingWith } from "./requirements.ts";
import { secretJson } from "./vault.ts";
import { findWorker } from "./workers.ts";

// Drafts the business case for a request its sponsor backed (docs/requests.md), in the engine. It has
// no tools and gives no figures of its own: every cost and saving is left for a person to fill in.
// Without a model, or when it fails, whoever writes the case starts from an empty one.

export const CASE_WRITER = "case-writer";
export { BUSINESS_CASE };

export const caseWriter = (): Agent => agentCalled(CASE_WRITER);

const MEANS = {
  reuse: "Use or extend something the organisation already has",
  buy: "Buy it",
  build: "Build it",
  other: "Anything else, such as changing how the work is done or switching a system off",
} as const;

const Text = (min: number, max: number) => z.string().trim().min(min).max(max);
/** `known` is everything it was given. A number or a name has to be in there already. */
export const draftSchema = (known: string, reuses: boolean) =>
  z
    .strictObject({
      problem: Text(20, 900),
      options: z
        .array(
          z.strictObject({
            kind: z.enum(["reuse", "buy", "build", "other"]),
            name: Text(3, 90),
            about: Text(10, 350),
            risks: Text(5, 300),
          }),
        )
        .min(1)
        .max(3),
      /** The place of the one it would recommend, from 1. */
      suggests: z.number().int().min(1).max(3).nullable(),
      why: Text(10, 700),
      measures: Text(10, 500),
      gaps: z.array(Text(5, 240)).max(4),
      /** What the recommended option must do, each one something to pass or fail. */
      musts: z.array(Text(8, 200)).min(1).max(6),
    })
    .superRefine((draft, c) => {
      const no = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      const { problem, options, why, measures, gaps, musts } = draft;
      const said = [
        ...[problem, why, measures, ...gaps, ...musts],
        ...options.flatMap(({ name, about, risks }) => [name, about, risks]),
      ].join("\n");
      const made = madeUp(said, known);
      if (made.length) {
        no("problem", `Nothing you were given says ${made.join(" or ")}. Use only what's there`);
      }
      if (draft.suggests !== null && draft.suggests > options.length) {
        no("suggests", "That isn't one of the options");
      }
      if (!reuses && options.some(({ kind }) => kind === "reuse")) {
        no("options", "The page shows nothing to reuse");
      }
    });

/** The draft as a case, with doing nothing first and every number still to fill in. */
export const caseFrom = (draft: z.infer<ReturnType<typeof draftSchema>>): CasePage => ({
  ...{ problem: draft.problem, why: draft.why, measures: draft.measures, gaps: draft.gaps },
  options: [
    NOTHING,
    ...draft.options.map((each) => ({ ...each, once: null, yearly: null, saves: null })),
  ],
  // Doing nothing is at 0, so its first option is at 1.
  pick: draft.suggests,
});

/** Puts what they already have first. The one it would recommend stays the same option. */
export function reuseFirst(draft: z.infer<ReturnType<typeof draftSchema>>) {
  const { options, suggests } = draft;
  const picked = suggests === null ? undefined : options[suggests - 1];
  const sorted = [
    ...options.filter(({ kind }) => kind === "reuse"),
    ...options.filter(({ kind }) => kind !== "reuse"),
  ];
  return { ...draft, options: sorted, suggests: picked ? sorted.indexOf(picked) + 1 : null };
}

/** Drafts the case for one backed request. The evaluation asks it here too, so it scores the same thing. */
export async function askToDraft(
  request: Pick<
    WorkRequest,
    | "title"
    | "words"
    | "facts"
    | "kind"
    | "answers"
    | "costs"
    | "page"
    | "notes"
    | "by"
    | "joined"
    | "sponsor"
    | "decided"
  >,
  { model, signal }: { model: LanguageModel; signal?: AbortSignal },
) {
  const { title, words, facts, kind, answers, costs, page, notes, decided } = request;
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
    // Written as a person would, so a figure it copies is one code finds here.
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
    backed: { by: request.sponsor, because: decided?.reasons ?? "" },
    kinds: MEANS,
  };
  const run = await runAgent({
    ...{ agent: caseWriter(), input, model, signal },
    output: draftSchema(JSON.stringify(input), page.reuse.length > 0),
  });
  return run.ok ? { ...run, answer: reuseFirst(run.answer) } : run;
}

export function caseWrites(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string) =>
    tx.query(
      `UPDATE business_cases SET draft_status = 'failed'
        WHERE request_id = $1 AND draft_status = 'waiting'`,
      [id],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<{ sponsor_id: string }>(
        `SELECT r.sponsor_id FROM business_cases c JOIN requests r ON r.id = c.request_id
          WHERE c.request_id = $1 AND c.org_id = $2 AND c.draft_status = 'waiting'`,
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
        await failed("The case has moved on.");
        return;
      }
      const { answers, page } = request;
      const agent = caseWriter();
      let run;
      try {
        run = await askToDraft(request, {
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
      const drafted = caseFrom(answer);
      await context.finish({ status: "done" }, async (tx) => {
        await tx.query(
          `UPDATE business_cases SET draft = $2, page = $3, draft_status = 'done'
            WHERE request_id = $1 AND draft_status = 'waiting'`,
          [
            job.ref,
            secretJson({ ...drafted, musts: answer.musts, by, model }),
            secretJson(drafted),
          ],
        );
        await tx.query(
          "UPDATE business_requirements SET page = $2 WHERE request_id = $1 AND page IS NULL",
          [job.ref, secretJson(startingWith(answers, page, answer.musts.join("\n")))],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
