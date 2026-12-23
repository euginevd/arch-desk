import { OUTLINE, quoteIsIn, SECTION_IDS, type SectionId } from "@arch-desk/checks";
import {
  type Agent,
  type LanguageModel,
  loadTeam,
  ModelRefused,
  resolveAgent,
  runAgent,
  type Team,
  withPicks,
} from "@arch-desk/engine";
import { Paragraph } from "@arch-desk/schemas";
import { z } from "zod";
import type { Db } from "./db.ts";
import { APP_AGENTS } from "./desk-agent.ts";
import { type DraftRow, type Written, gapsIn, wholeText } from "./drafts.ts";
import type { JobHandler } from "./loop.ts";
import { secretJson } from "./vault.ts";

// Writes the missing sections of a solution design, in the engine. It only ever suggests: each one
// carries the person's own words it came from, code checks those words are really there, and nothing
// goes for review until the person has said each section is right.

export const DESIGN_WRITER = "design-writer";
export const DRAFT_COULD_NOT = "Desk couldn't write that. Try again, or write it yourself.";

let agents: Team | null = null;
export const designWriter = (): Agent =>
  resolveAgent((agents ??= withPicks(loadTeam(APP_AGENTS))), DESIGN_WRITER);

/** What the agent hands over. A section with no real quote behind it is turned down. */
export const writtenSchema = (given: { wanted: readonly SectionId[]; words: string }) =>
  z.strictObject({
    sections: z
      .array(
        z
          .strictObject({
            id: z.enum(SECTION_IDS as [SectionId, ...SectionId[]]),
            text: Paragraph,
            /** The person's own words it rests on, copied exactly. */
            from: Paragraph,
          })
          .superRefine((each, c) => {
            if (!given.wanted.includes(each.id)) {
              c.addIssue({ code: "custom", path: ["id"], message: "That section wasn't asked for" });
            }
            if (!quoteIsIn(given.words, each.from)) {
              c.addIssue({
                code: "custom",
                path: ["from"],
                message: "Copy the words exactly from the document or from what they said",
              });
            }
          }),
      )
      .max(SECTION_IDS.length)
      .refine((all) => new Set(all.map((each) => each.id)).size === all.length, "One of each"),
    /** One question, when something that matters is still missing. */
    ask: z.string().trim().min(1).max(300).nullable(),
  });

export interface TurnRow {
  id: string;
  draft_id: string;
  section: SectionId | null;
  said: string | null;
  status: "waiting" | "done" | "failed";
  answer: { wrote: SectionId[]; ask: string | null } | null;
  problem: string | null;
  asked_at: Date;
}

export function draftWriter(opts: { modelFor: (agent: Agent) => LanguageModel }): JobHandler {
  const fail = (tx: Db, id: string, tokens = 0) =>
    tx.query(
      `UPDATE draft_turns SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
        WHERE id = $1 AND status = 'waiting'`,
      [id, DRAFT_COULD_NOT, tokens],
    );
  return {
    async run(job, context) {
      const { db } = context;
      const { rows } = await db.query<TurnRow>(
        "SELECT * FROM draft_turns WHERE org_id = $1 AND id = $2",
        [job.orgId, job.ref],
      );
      const turn = rows[0];
      // The person may have thrown the draft away, or sent it.
      if (turn?.status !== "waiting") return;
      const { rows: found } = await db.query<DraftRow>(
        "SELECT * FROM solution_drafts WHERE id = $1",
        [turn.draft_id],
      );
      const draft = found[0];
      if (!draft) return;
      const { rows: before } = await db.query<TurnRow>(
        `SELECT * FROM draft_turns WHERE draft_id = $1 AND id <> $2 AND said IS NOT NULL
          ORDER BY asked_at DESC LIMIT 12`,
        [draft.id, turn.id],
      );
      const said = [...before].reverse().map((each) => ({
        said: each.said,
        thenAsked: each.answer?.ask ?? null,
      }));
      const wanted = turn.section ? [turn.section] : gapsIn(draft);
      // Quotes have to come from the person's own words, so Desk's unchecked ones are kept apart.
      const document = wholeText(draft, "ok");
      const guesses = OUTLINE.flatMap(({ id }) => {
        const each = draft.sections[id];
        return each && !each.ok ? [{ id, text: each.text }] : [];
      });
      const failed = (error: string, tokens = 0) =>
        context.finish({ status: "failed", error }, async (tx) => {
          await fail(tx, turn.id, tokens);
        });
      const agent = designWriter();
      let run;
      try {
        run = await runAgent({
          agent,
          model: context.meter(opts.modelFor(agent), agent.name),
          signal: context.signal,
          input: {
            wanted: OUTLINE.filter((each) => wanted.includes(each.id)).map(
              ({ id, heading, guide }) => ({ id, heading, guide }),
            ),
            document: document || "Nothing yet.",
            said: turn.said ?? "Nothing. Use the document.",
            earlier: said,
            drafted: guesses,
          },
          output: writtenSchema({
            wanted,
            words: [document, ...said.map((each) => each.said), turn.said].join("\n\n"),
          }),
        });
      } catch (error) {
        if (!(error instanceof ModelRefused)) throw error;
        await failed(error.message);
        return;
      }
      context.signal.throwIfAborted();
      if (!run.ok) {
        await failed(run.problem, run.tokens.total);
        return;
      }
      const { answer, agent: by, model, tokens } = run;
      await context.finish({ status: "done" }, async (tx) => {
        const { rows: now } = await tx.query<DraftRow>(
          "SELECT * FROM solution_drafts WHERE id = $1 FOR UPDATE",
          [draft.id],
        );
        if (!now[0]) return;
        const sections: Partial<Record<SectionId, Written>> = { ...now[0].sections };
        for (const each of answer.sections) {
          // What the person has said is right since stays theirs, unless they asked for this one.
          if (sections[each.id]?.ok && !turn.section) continue;
          sections[each.id] = { text: each.text, from: each.from, by: "desk", ok: false };
        }
        await tx.query(
          "UPDATE solution_drafts SET sections = $2::jsonb, updated_at = now() WHERE id = $1",
          [draft.id, secretJson(sections)],
        );
        await tx.query(
          `UPDATE draft_turns SET status = 'done', answer = $2::jsonb, agent = $3, model = $4,
                  tokens = $5, ended_at = now() WHERE id = $1`,
          [
            turn.id,
            secretJson({ wrote: answer.sections.map((each) => each.id), ask: answer.ask }),
            by,
            model,
            tokens.total,
          ],
        );
      });
    },
    async failed(tx, job) {
      await fail(tx, job.ref);
    },
  };
}
