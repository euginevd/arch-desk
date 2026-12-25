import { designSections, OUTLINE, quoteIsIn, SECTION_IDS, type SectionId } from "@arch-desk/checks";
import {
  type Agent,
  type AgentRun,
  type LanguageModel,
  ModelRefused,
  runAgent,
} from "@arch-desk/engine";
import { z } from "zod";
import type { Db } from "./db.ts";
import { DesignRefused } from "./designs.ts";
import { designWriter, writtenSchema } from "./draft-writer.ts";
import { type DraftRow, type Drafts, wholeText, withSupporting } from "./drafts.ts";
import { inputGate } from "./gate.ts";
import { enqueue } from "./jobs.ts";
import { spend } from "./limits.ts";
import type { JobHandler } from "./loop.ts";
import { secret, secretJson } from "./vault.ts";
import { check, json, type On, param, Words } from "./work.ts";
import type { WorkDeps } from "./work-routes.ts";

// Writing help for one section of a draft: a short note becomes a paragraph, or a gap gets an answer
// from what the design already says. Nothing is saved to the design. The person reads it, changes it
// and saves it themselves, or doesn't. The model key is with the engine, so each one is a job, and
// the server waits for it.

/** The job that writes one. Its ref is the row's id. */
export const DRAFT_HELP = "draft-help";
export const HELP_OFF = "Writing help isn't on here, so write this one yourself.";
export const HELP_COULD_NOT = "The desk couldn't write that. Try again, or write it yourself.";
export const HELP_LIMIT =
  "The desk has reached its usage limit, so writing help has stopped for now. You can keep typing it yourself.";
const HELP_SLOW = "The desk is taking too long. Try again, or write it yourself.";
/** The longest a person waits. */
const WAIT_MS = 45_000;
const LOOK_MS = 100;

export interface Help {
  /** The words to check, or null when there's nothing to write from yet. */
  text: string | null;
  /** The words it rests on, and the file or heading they're in. */
  from: { quote: string; where: string }[];
  /** What's still missing. */
  ask: string[];
}

const HelpSchema = z.strictObject({
  section: z
    .enum(SECTION_IDS as [string, ...string[]])
    .transform((id) => id as (typeof SECTION_IDS)[number]),
  note: Words(4000).optional(),
});

interface HelpRow {
  id: string;
  draft_id: string;
  section: SectionId;
  note: string | null;
  status: "waiting" | "done" | "failed";
  answer: Help | null;
  problem: string | null;
}

const NOTE = "Your note";

/** Where a quote is: their note, a supporting document, or a heading in the design. */
export function whereIs(
  quote: string,
  given: { note: string | null; document: string; supporting: DraftRow["supporting"] },
): string {
  if (given.note && (given.note.trim() === quote.trim() || quoteIsIn(given.note, quote))) {
    return NOTE;
  }
  const inDesign = designSections(given.document, {}).find((each) => quoteIsIn(each.text, quote));
  if (inDesign) return inDesign.heading || "Your design";
  return given.supporting.find((each) => quoteIsIn(each.text, quote))?.name ?? "Your design";
}

/** Why there's no answer, for the person. A limit is said plainly, because trying again won't help. */
export const whyNoHelp = (run: Extract<AgentRun<unknown>, { ok: false }>): string =>
  run.refusal === "model-failed" &&
  /credit balance|Claude plan|usage limits?|spend limit|rate limit|quota|too many requests/i.test(
    run.problem,
  )
    ? HELP_LIMIT
    : HELP_COULD_NOT;

export function draftHelpRoutes(on: On, deps: WorkDeps, store: Drafts) {
  const { db } = deps;
  const gate = inputGate(db);

  on("POST", "/drafts/:id/help", "designs.submit", async (c) => {
    const worker = c.get("worker");
    const id = param(c, "id");
    const { section, note = null } = check(HelpSchema, await json(c));
    if (!deps.writingHelp(worker)) throw new DesignRefused("no-engine", HELP_OFF);
    await gate.words(worker, "draft", note);
    // Theirs, with nothing in it that can't go to the AI, and money left this month.
    await store.canAsk(worker, id);
    await spend(db, "drafts", worker.id);
    const asked = await db.transaction(async (tx) => {
      // One the server never came back for, such as when it was restarted.
      await tx.query("DELETE FROM draft_helps WHERE asked_at < now() - interval '1 hour'");
      const { rows } = await tx.query<{ id: string }>(
        "INSERT INTO draft_helps (draft_id, org_id, section, note) VALUES ($1, $2, $3, $4) RETURNING id",
        [id, worker.orgId, section, secret(note)],
      );
      const ref = rows[0]?.id ?? "";
      await enqueue(tx, { orgId: worker.orgId, kind: DRAFT_HELP, ref });
      return ref;
    });
    try {
      const until = Date.now() + WAIT_MS;
      while (Date.now() < until && !c.req.raw.signal.aborted) {
        const { rows } = await db.query<HelpRow>("SELECT * FROM draft_helps WHERE id = $1", [
          asked,
        ]);
        const now = rows[0];
        // The draft was thrown away while they waited.
        if (!now) throw new DesignRefused("missing", "No such draft.");
        if (now.status === "done" && now.answer) return c.json(now.answer);
        if (now.status === "failed") {
          throw new DesignRefused("no-engine", now.problem ?? HELP_COULD_NOT);
        }
        await new Promise((next) => setTimeout(next, LOOK_MS));
      }
      throw new DesignRefused("no-engine", HELP_SLOW);
    } finally {
      await db.query("DELETE FROM draft_helps WHERE id = $1", [asked]);
    }
  });
}

/** Writes one, in the engine. The agent has no tools: it's handed the words, and hands words back. */
export function draftHelper(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string, problem: string) =>
    tx.query(
      "UPDATE draft_helps SET status = 'failed', problem = $2 WHERE id = $1 AND status = 'waiting'",
      [id, problem],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<HelpRow>(
        "SELECT * FROM draft_helps WHERE org_id = $1 AND id = $2",
        [job.orgId, job.ref],
      );
      const help = rows[0];
      // Nobody is waiting for it any more.
      if (help?.status !== "waiting") return;
      const { rows: found } = await db.query<DraftRow>(
        "SELECT * FROM solution_drafts WHERE id = $1",
        [help.draft_id],
      );
      const draft = found[0];
      if (!draft) return;
      const { note, section } = help;
      const design = wholeText(draft, "ok");
      const document = withSupporting(design, draft.supporting);
      const written = draft.sections[section];
      const drafted = written && !written.ok ? [{ id: section, text: written.text }] : [];
      const agent = designWriter();
      let run;
      try {
        run = await runAgent({
          agent,
          model: context.meter(opts.modelFor(agent), agent.name),
          signal: context.signal,
          input: {
            wanted: OUTLINE.filter((each) => each.id === section).map(({ id, heading, guide }) => ({
              ...{ id, heading, guide },
            })),
            document: document || "Nothing yet.",
            said: note ?? "Nothing. Use the document.",
            earlier: [],
            drafted,
          },
          output: writtenSchema({
            wanted: [section],
            words: [document, note].join("\n\n"),
            said: note,
            drafted: drafted.map((each) => each.text).join("\n\n"),
          }),
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await context.finish({ status: "failed", error: error.message }, async (tx) => {
          await fail(tx, help.id, HELP_COULD_NOT);
        });
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        const { problem } = run;
        const why = whyNoHelp(run);
        await context.finish({ status: "failed", error: problem }, async (tx) => {
          await fail(tx, help.id, why);
        });
        return;
      }
      const [one] = run.answer.sections;
      const { ask } = run.answer;
      const answer: Help = {
        text: one?.text ?? null,
        from: one
          ? [
              {
                quote: one.from,
                where: whereIs(one.from, {
                  ...{ note, document: design, supporting: draft.supporting },
                }),
              },
            ]
          : [],
        ask: ask ? [ask] : [],
      };
      await context.finish({ status: "done" }, async (tx) => {
        await tx.query("UPDATE draft_helps SET status = 'done', answer = $2::jsonb WHERE id = $1", [
          help.id,
          secretJson(answer),
        ]);
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref, HELP_COULD_NOT);
    },
  };
}
