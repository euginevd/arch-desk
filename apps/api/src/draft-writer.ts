import { isThereOnce, OUTLINE, quoteIsIn, SECTION_IDS, type SectionId } from "@arch-desk/checks";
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
import { type ItemState, resolving } from "./resolve.ts";
import { secretJson } from "./vault.ts";

// Writes the missing sections of a solution design, in the engine. It only ever suggests: each one
// carries the person's own words it came from, code checks those words are really there, and nothing
// goes for review until the person has said each section is right.

export const DESIGN_WRITER = "design-writer";
export const FINDING_FIXER = "finding-fixer";
export const DRAFT_COULD_NOT = "Desk couldn't write that. Try again, or write it yourself.";

let agents: Team | null = null;
const own = (name: string): Agent =>
  resolveAgent((agents ??= withPicks(loadTeam(APP_AGENTS))), name);
export const designWriter = () => own(DESIGN_WRITER);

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
              c.addIssue({
                code: "custom",
                path: ["id"],
                message: "That section wasn't asked for",
              });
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

const WORDS = "two three four five six seven eight nine ten eleven twelve".split(" ");
/** Every number in it, with "four" and "4" as the same one. */
const numbers = (text: string) =>
  text
    .toLowerCase()
    .replace(/\b[a-z]+\b/g, (word) => {
      const at = WORDS.indexOf(word);
      return at < 0 ? word : String(at + 2);
    })
    .match(/\d+(?:[.,:]\d+)*/g) ?? [];

/** A change that settles a finding, or the question that has to be answered first. */
export const fixSchema = (given: { document: string; said: string }) =>
  z
    .strictObject({
      before: Paragraph.nullable(),
      after: Paragraph.nullable(),
      ask: z.string().trim().min(1).max(400).nullable(),
    })
    .superRefine(({ before, after, ask }, c) => {
      const say = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      if ((after === null) === (ask === null)) say("ask", "Write the change, or ask. Not both");
      if (before !== null && after === null) say("before", "There's no change to put in its place");
      if (before !== null && !isThereOnce(given.document, before)) {
        say("before", "Copy the words exactly from the document, enough of them to be there once");
      }
      // The likeliest thing to be made up, and the easiest to check.
      const known = new Set(numbers(`${given.document}\n${given.said}`));
      const made = numbers(after ?? "").filter((each) => !known.has(each));
      if (made.length) {
        say("after", `Nobody gave ${made.join(" or ")}. Ask for it, or leave it out`);
      }
    });

export interface TurnRow {
  id: string;
  draft_id: string;
  section: SectionId | null;
  finding: string | null;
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

  /** Writes the change that would settle a finding. The person puts it in, or doesn't. */
  async function fix(
    turn: TurnRow,
    id: string,
    draft: DraftRow,
    orgId: string,
    context: Parameters<JobHandler["run"]>[1],
  ) {
    const failed = (error: string, tokens = 0) =>
      context.finish({ status: "failed", error }, async (tx) => {
        await fail(tx, turn.id, tokens);
      });
    const about = await resolving(context.db).finding(orgId, draft.design_id ?? "", id);
    if (!about) {
      await failed("The finding isn't there any more.");
      return;
    }
    const { finding, rule, under } = about;
    const agent = own(FINDING_FIXER);
    const said = turn.said ?? "";
    let run;
    try {
      run = await runAgent({
        agent,
        model: context.meter(opts.modelFor(agent), agent.name),
        signal: context.signal,
        input: {
          finding: {
            title: finding.title,
            why: finding.why,
            where: finding.where,
            evidence: finding.evidence,
            suggested: finding.fix,
          },
          standard: rule
            ? { name: rule.name, says: rule.text, meetsIt: rule.passes, doesNot: rule.fails }
            : "Not in use any more.",
          document: draft.body,
          said: said || "Nothing yet.",
        },
        output: fixSchema({ document: draft.body, said }),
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
    const next: ItemState = answer.after
      ? { is: "suggested", change: { before: answer.before, after: answer.after, under } }
      : { is: "asked", ask: answer.ask ?? undefined };
    await context.finish({ status: "done" }, async (tx) => {
      const { rows } = await tx.query<DraftRow>(
        "SELECT * FROM solution_drafts WHERE id = $1 FOR UPDATE",
        [draft.id],
      );
      if (!rows[0]) return;
      await tx.query(
        "UPDATE solution_drafts SET items = $2::jsonb, updated_at = now() WHERE id = $1",
        [draft.id, secretJson({ ...rows[0].items, [id]: next })],
      );
      await tx.query(
        `UPDATE draft_turns SET status = 'done', answer = $2::jsonb, agent = $3, model = $4,
                tokens = $5, ended_at = now() WHERE id = $1`,
        [turn.id, secretJson({ wrote: [], ask: answer.ask }), by, model, tokens.total],
      );
    });
  }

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
      if (turn.finding) {
        await fix(turn, turn.finding, draft, job.orgId, context);
        return;
      }
      const { rows: before } = await db.query<TurnRow>(
        `SELECT * FROM draft_turns WHERE draft_id = $1 AND id <> $2 AND said IS NOT NULL AND finding IS NULL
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
