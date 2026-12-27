import {
  changedAll,
  changedBack,
  isThereOnce,
  madeUp,
  NOT_KNOWN,
  numbersIn,
  OUTLINE,
  quoteIsIn,
  SECTION_IDS,
  type SectionId,
} from "@arch-desk/checks";
import {
  type Agent,
  agentCalled,
  type LanguageModel,
  ModelRefused,
  runAgent,
} from "@arch-desk/engine";
import { type Finding, Line, Paragraph, type Rule } from "@arch-desk/schemas";
import { z } from "zod";
import type { Db } from "./db.ts";
import {
  type Checked,
  type DraftRow,
  type Written,
  fixedIn,
  gapsIn,
  keepRewrite,
  wholeText,
  withSupporting,
} from "./drafts.ts";
import type { JobHandler } from "./loop.ts";
import { type ItemState, resolving } from "./resolve.ts";
import { sha256 } from "./designs.ts";
import { rules } from "./rules.ts";
import { rewriteDesign } from "./rewrite.ts";
import { secretJson } from "./vault.ts";

// Writes the missing sections of a solution design, in the engine. It only ever suggests: each one
// carries the person's own words it came from, code checks those words are really there, and nothing
// goes for review until the person has said each section is right.

export const DESIGN_WRITER = "design-writer";
export const DESIGN_CHECKER = "design-checker";
export const CHECK_COULD_NOT = "The check didn't finish. Try again, or send it without one.";
export const REWRITE_COULD_NOT =
  "The desk couldn't write your document into the template. Try again, or send it as it is.";
export const DRAFT_COULD_NOT = "The desk couldn't write that. Try again, or write it yourself.";

const own = (name: string): Agent => agentCalled(name);
export const designWriter = () => own(DESIGN_WRITER);
/** The four that help with one part of a design each. */
export type WritingJob =
  "document-sorter" | "section-rewriter" | "finding-answerer" | "diagram-redrawer";
export const writerCalled = (name: WritingJob): Agent => agentCalled(name);

/** What the agent hands over. A section with no real quote behind it is turned down. */
export const writtenSchema = (given: {
  wanted: readonly SectionId[];
  words: string;
  /** What they just typed, which can be too short to look for in the rest. */
  said?: string | null;
  /** What Desk wrote before, which was checked the same way then. */
  drafted?: string;
}) => {
  const known = `${given.words}\n${given.drafted ?? ""}`;
  return z.strictObject({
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
            if (!quoteIsIn(given.words, each.from) && each.from !== given.said?.trim()) {
              c.addIssue({
                code: "custom",
                path: ["from"],
                message: "Copy the words exactly from the document or from what they said",
              });
            }
            // A diagram's first line is Mermaid's own, not a name.
            const made = madeUp(each.text.replace(/^\s*(flowchart|graph) [A-Z]{2}\b/gm, ""), known);
            if (made.length) {
              c.addIssue({
                code: "custom",
                path: ["text"],
                message: `Nobody gave ${made.join(" or ")}. Ask for it, or leave it out`,
              });
            }
          }),
      )
      .max(SECTION_IDS.length)
      .refine((all) => new Set(all.map((each) => each.id)).size === all.length, "One of each"),
    /** One question, when something that matters is still missing. */
    ask: z.string().trim().min(1).max(300).nullable(),
    /** What it says back, when they asked something or there was nothing to write. */
    reply: z.string().trim().min(1).max(400).nullable().default(null),
  });
};

/** A change that settles a finding, or the question that has to be answered first. */
export const fixSchema = (given: { document: string; said: string }) =>
  z
    .strictObject({
      before: Paragraph.nullable(),
      after: Paragraph.nullable(),
      also: z
        .array(z.strictObject({ before: Paragraph, after: Paragraph }))
        .max(8)
        .default([]),
      ask: z.string().trim().min(1).max(400).nullable(),
    })
    .superRefine(({ before, after, also, ask }, c) => {
      const say = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      if ((after === null) === (ask === null)) say("ask", "Write the change, or ask. Not both");
      if (before !== null && after === null) say("before", "There's no change to put in its place");
      if (before !== null && !isThereOnce(given.document, before)) {
        say("before", "Copy the words exactly from the document, enough of them to be there once");
      } else if (also.length) {
        // Made and taken back out here, so the person never meets one that can't be.
        const whole = after === null ? null : { before, after, also, under: null };
        const made = whole && changedAll(given.document, whole);
        if (!whole || !made) {
          const all =
            "Copy each before exactly, enough of it to be there once, with none overlapping";
          say("also", all);
        } else if (changedBack(made, whole) === null) {
          say("also", "Use the whole line or table row in each, so every after is there once");
        }
      }
      // The likeliest thing to be made up, and the easiest to check.
      const known = new Set(numbersIn(`${given.document}\n${given.said}`));
      const made = numbersIn([after ?? "", ...also.map((each) => each.after)].join("\n")).filter(
        (each) => !known.has(each),
      );
      if (made.length) {
        say("after", `Nobody gave ${made.join(" or ")}. Ask for it, or leave it out`);
      }
    });

/** What a check before sending can hand over: a real standard, and words that are really there. */
export const checkSchema = (given: { document: string; rules: readonly string[] }) =>
  z.strictObject({
    points: z
      .array(
        z
          .strictObject({
            rule: z.string(),
            title: Line,
            quote: Paragraph.nullable(),
            why: Paragraph,
            fix: Paragraph,
          })
          .superRefine((each, c) => {
            const say = (path: string, message: string) => {
              c.addIssue({ code: "custom", path: [path], message });
            };
            if (!given.rules.includes(each.rule)) say("rule", "That standard isn't on the list");
            if (each.quote !== null && !quoteIsIn(given.document, each.quote)) {
              say("quote", "Copy the words exactly from the document, or use null");
            }
          }),
      )
      .max(8),
  });

type RunOn = { model: LanguageModel; signal?: AbortSignal };

/** Asks the design writer for these sections. The evaluation asks it here too, so it scores the same thing. */
export function askToWrite(
  given: {
    wanted: readonly SectionId[];
    /** The wanted ones they've agreed to already, which can only be added to. */
    accepted?: readonly SectionId[];
    document: string;
    said: string | null;
    earlier?: readonly { said: string | null; thenAsked: string | null }[];
    drafted?: readonly { id: SectionId; text: string }[];
  },
  { model, signal }: RunOn,
) {
  const { wanted, accepted = [], document, said, earlier = [], drafted = [] } = given;
  return runAgent({
    ...{ agent: designWriter(), model, signal },
    input: {
      wanted: OUTLINE.filter((each) => wanted.includes(each.id)).map(({ id, heading, guide }) => ({
        ...{ id, heading, guide },
        ...(accepted.includes(id) && { accepted: true }),
      })),
      document: document || "Nothing yet.",
      said: said ?? "Nothing. Use the document.",
      ...{ earlier, drafted },
    },
    output: writtenSchema({
      ...{ wanted, said },
      words: [document, ...earlier.map((each) => each.said), said].join("\n\n"),
      drafted: drafted.map((each) => each.text).join("\n\n"),
    }),
  });
}

/** Asks for the change that would settle a finding, or the question that has to be answered first. */
export function askToFix(
  given: {
    finding: Pick<Finding, "title" | "why" | "where" | "evidence" | "fix">;
    rule: Pick<Rule, "name" | "text" | "passes" | "fails"> | null;
    document: string;
    /** Everything they've said about this finding, oldest first. */
    said: string;
    /** What it asked last, which a short answer only makes sense beside. */
    asked?: string | undefined;
  },
  { model, signal }: RunOn,
) {
  const { finding, rule, document, said, asked } = given;
  const { title, why, where, evidence, fix } = finding;
  return runAgent({
    ...{ agent: writerCalled("finding-answerer"), model, signal },
    input: {
      finding: { title, why, where, evidence, suggested: fix },
      standard: rule
        ? { name: rule.name, says: rule.text, meetsIt: rule.passes, doesNot: rule.fails }
        : "Not in use any more.",
      document,
      said: said || "Nothing yet.",
      ...(asked && { youAskedLast: asked }),
    },
    output: fixSchema({ document, said }),
  });
}

export interface TurnRow {
  id: string;
  draft_id: string;
  section: SectionId | null;
  finding: string | null;
  rewrites: boolean;
  checks: boolean;
  said: string | null;
  status: "waiting" | "done" | "failed";
  answer: { wrote: SectionId[]; ask: string | null; reply?: string | null } | null;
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

  /** Writes the whole document into the template, however long it is. */
  async function restyle(
    turn: TurnRow,
    draft: DraftRow,
    jobId: string,
    context: Parameters<JobHandler["run"]>[1],
  ) {
    // Its saved steps hold the document's words, so they go as soon as it's over.
    const forget = (tx: Db) => tx.query("DELETE FROM job_steps WHERE job_id = $1", [jobId]);
    const stopped = (error: string, tokens = 0) =>
      context.finish({ status: "failed", error }, async (tx) => {
        await tx.query(
          `UPDATE draft_turns SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
            WHERE id = $1 AND status = 'waiting'`,
          [turn.id, REWRITE_COULD_NOT, tokens],
        );
        await forget(tx);
      });
    let out;
    try {
      out = await rewriteDesign(draft.body, {
        agent: writerCalled,
        model: (agent) => context.meter(opts.modelFor(agent), agent.name),
        ...{ store: context.store, signal: context.signal },
        onProgress: async (done, of) => {
          await context.db.query("UPDATE draft_turns SET answer = $2::jsonb WHERE id = $1", [
            turn.id,
            secretJson({ done, of }),
          ]);
        },
      });
    } catch (error) {
      if (!(error instanceof ModelRefused)) throw error;
      await stopped(error.message);
      return;
    }
    if (!out.ok) {
      await stopped(out.problem, out.tokens);
      return;
    }
    const { rewritten, by, model, tokens } = out;
    const { texts, ...rewrite } = rewritten;
    await context.finish({ status: "done" }, async (tx) => {
      await forget(tx);
      const { rows } = await tx.query<DraftRow>(
        "SELECT * FROM solution_drafts WHERE id = $1 FOR UPDATE",
        [draft.id],
      );
      // Thrown away, or changed under it, such as when something private was taken out.
      if (rows[0]?.body !== draft.body) {
        await fail(tx, turn.id, tokens);
        return;
      }
      await keepRewrite(tx, draft.id, texts, rewrite);
      await tx.query(
        `UPDATE draft_turns SET status = 'done', answer = $2::jsonb, agent = $3, model = $4,
                tokens = $5, ended_at = now() WHERE id = $1`,
        [turn.id, secretJson({ wrote: Object.keys(texts), ask: null }), by, model, tokens],
      );
    });
  }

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
    const agent = writerCalled("finding-answerer");
    // Each answer comes as its own turn, so the ones before go too, or it asks for them again.
    const { rows: before } = await context.db.query<Pick<TurnRow, "said">>(
      `SELECT said FROM draft_turns
        WHERE draft_id = $1 AND finding = $2 AND id <> $3 AND said IS NOT NULL
        ORDER BY asked_at DESC LIMIT 6`,
      [draft.id, id, turn.id],
    );
    const said = [...before.reverse().map((each) => each.said), turn.said]
      .filter(Boolean)
      .join("\n");
    const asked = draft.items[id]?.ask;
    let run;
    try {
      run = await askToFix(
        { finding, rule, document: fixedIn(draft), said, asked },
        { model: context.meter(opts.modelFor(agent), agent.name), signal: context.signal },
      );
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
      ? {
          is: "suggested",
          change: { before: answer.before, after: answer.after, also: answer.also, under },
        }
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

  /** Reads the draft against the standards, for its owner alone. */
  async function look(
    turn: TurnRow,
    draft: DraftRow,
    orgId: string,
    context: Parameters<JobHandler["run"]>[1],
  ) {
    const stopped = (error: string, tokens = 0) =>
      context.finish({ status: "failed", error }, async (tx) => {
        await tx.query(
          `UPDATE draft_turns SET status = 'failed', problem = $2, tokens = $3, ended_at = now()
            WHERE id = $1 AND status = 'waiting'`,
          [turn.id, CHECK_COULD_NOT, tokens],
        );
      });
    const inUse = await rules(context.db).inUse(orgId);
    if (!inUse) {
      await stopped("No standards are published.");
      return;
    }
    const agent = own(DESIGN_CHECKER);
    const document = withSupporting(wholeText(draft, "ok"), draft.supporting);
    let run;
    try {
      run = await runAgent({
        agent,
        model: context.meter(opts.modelFor(agent), agent.name),
        signal: context.signal,
        input: {
          standards: inUse.rules.map(({ id, name, strength, text, passes, fails }) => ({
            ...{ id, name, strength, says: text, meetsIt: passes, doesNot: fails },
          })),
          document,
        },
        output: checkSchema({ document, rules: inUse.rules.map((each) => each.id) }),
      });
    } catch (error) {
      if (!(error instanceof ModelRefused)) throw error;
      await stopped(error.message);
      return;
    }
    context.signal.throwIfAborted();
    if (!run.ok) {
      await stopped(run.problem, run.tokens.total);
      return;
    }
    const { answer, agent: by, model, tokens } = run;
    const names = new Map(inUse.rules.map((each) => [each.id, each.name]));
    const checked: Checked = {
      of: sha256(document),
      points: answer.points.map((each) => ({ ...each, ruleName: names.get(each.rule) ?? "" })),
    };
    await context.finish({ status: "done" }, async (tx) => {
      await tx.query(
        `UPDATE draft_turns SET status = 'done', answer = $2::jsonb, agent = $3, model = $4,
                tokens = $5, ended_at = now() WHERE id = $1`,
        [turn.id, secretJson(checked), by, model, tokens.total],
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
      if (turn.checks) {
        await look(turn, draft, job.orgId, context);
        return;
      }
      if (turn.rewrites) {
        await restyle(turn, draft, job.id, context);
        return;
      }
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
      const gaps = gapsIn(draft);
      // Words they've accepted can be added to from what they say next, and are never replaced.
      const accepted =
        turn.section || !turn.said
          ? []
          : OUTLINE.map(({ id }) => id).filter(
              (id) => draft.sections[id]?.ok && !gaps.includes(id),
            );
      const wanted = turn.section ? [turn.section] : [...gaps, ...accepted];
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
        run = await askToWrite(
          { wanted, accepted, document, said: turn.said, earlier: said, drafted: guesses },
          { model: context.meter(opts.modelFor(agent), agent.name), signal: context.signal },
        );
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
        const wrote: SectionId[] = [];
        for (const each of answer.sections) {
          const now = sections[each.id];
          // What the person has said is right stays, word for word. More can go after it, to check.
          if (now?.ok && !turn.section) {
            if (!accepted.includes(each.id) || now.text.includes(each.text)) continue;
            // A drawing is changed as a drawing, so words never go after one.
            if (each.id === "diagram") continue;
            const text = now.text.startsWith(NOT_KNOWN) ? each.text : `${now.text}\n\n${each.text}`;
            sections[each.id] = { text, from: each.from, by: "desk", ok: false };
            wrote.push(each.id);
            continue;
          }
          wrote.push(each.id);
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
            secretJson({ wrote, ask: answer.ask, reply: answer.reply }),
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
