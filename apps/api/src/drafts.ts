import {
  covered,
  type DesignFile,
  joined,
  NOT_KNOWN,
  OUTLINE,
  type SectionId,
  type Sensitive,
  sensitive,
  type Steering,
  steering,
  withoutSensitive,
  withSections,
} from "@arch-desk/checks";
import { z } from "zod";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { DesignRefused, type Submission } from "./designs.ts";
import { engineStatus, enqueue } from "./jobs.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import type { Worker } from "./roles.ts";
import { secret, secretJson } from "./vault.ts";

// Solution designs on their way to a review. Files or a chat start one, code finds which sections of
// the template are missing, and the person fills only those, with Desk's help if they want it. A
// draft is its owner's alone until it's sent.

/** The job that writes sections. Its ref is the turn's id. */
export const DRAFT_TURN = "draft-turn";
/** The most someone can have on the go. Sending or deleting one makes room. */
export const MAX_DRAFTS = 20;
/** How often Desk can be asked about one draft. */
export const MAX_TURNS = 40;

/** What was written for a section the files didn't have. */
export interface Written {
  text: string;
  /** The person's own words Desk wrote it from. */
  from: string | null;
  by: "desk" | "person";
  /** The person has said it's right. */
  ok: boolean;
}

export interface DraftRow {
  id: string;
  org_id: string;
  person_id: string;
  team_id: string;
  design_id: string | null;
  name: string;
  ai_system: boolean;
  body: string;
  files: Submission["files"];
  pictures: boolean;
  unseen: string[];
  sections: Partial<Record<SectionId, Written>>;
  cleared: string[];
  created_at: Date;
  updated_at: Date;
}

export interface DraftSection {
  id: SectionId;
  heading: string;
  guide: string;
  needed: boolean;
  /** Where it stands: in the files, to check, right, or still empty. */
  state: "in-document" | "to-check" | "done" | "empty";
  text: string | null;
  from: string | null;
  by: "document" | "desk" | "person" | null;
}

export interface DraftView {
  id: string;
  name: string;
  /** `architect` is the named architect who looks after the team, when there is one. */
  team: { id: string; name: string; architect: string | null };
  aiSystem: boolean;
  /** The design this is the next version of. */
  design: { id: string; name: string } | null;
  files: string[];
  /** A diagram could be one of the pictures in the files. */
  pictures: boolean;
  sections: DraftSection[];
  /** What has to be sorted out before anything goes to the AI. */
  found: Sensitive[];
  /** The last thing Desk was asked, and what it said. */
  turns: {
    id: string;
    section: SectionId | null;
    said: string | null;
    status: "waiting" | "done" | "failed";
    wrote: SectionId[];
    ask: string | null;
    problem: string | null;
  }[];
  /** What to answer next in the chat, or null once every section has something in it. */
  next: string | null;
  /** Other documents that would help, by their template. */
  also: { template: "privacy-assessment" | "exception-request"; why: string }[];
  /** Whether Desk can write now, or why not. */
  asking: { open: boolean; says: string | null };
  /** Every section is in the files, or the person has said it's right. */
  ready: boolean;
  updatedAt: string;
}

const NO_MODEL = "Desk can't write for you right now, so fill these in yourself.";
const PICTURE = "The diagram is a picture in the attached file.";

const asFile = (draft: Pick<DraftRow, "body">): DesignFile => ({
  name: "design.md",
  text: draft.body,
});
/** The sections the files didn't have, and nobody has said are right yet. */
export const gapsIn = (draft: Pick<DraftRow, "body" | "sections">): SectionId[] => {
  const has = covered([asFile(draft)]);
  return OUTLINE.filter(({ id }) => has[id] === undefined && !draft.sections[id]?.ok).map(
    ({ id }) => id,
  );
};
/**
 * The document as it stands, with every section that's been written. With "ok", only what's in the
 * files or the person has said is right: their own words, and none of Desk's guesses.
 */
export const wholeText = (draft: Pick<DraftRow, "body" | "sections">, only?: "ok"): string => {
  const has = covered([asFile(draft)]);
  const added = Object.fromEntries(
    Object.entries(draft.sections).flatMap(([id, each]) =>
      has[id as SectionId] === undefined && (!only || each.ok) ? [[id, each.text]] : [],
    ),
  );
  return Object.keys(added).length || draft.body ? withSections(draft.body, added).trim() : "";
};
const foundIn = (draft: DraftRow) =>
  sensitive(wholeText(draft)).filter((each) => !draft.cleared.includes(each.id));

/** What Desk asks about each section when nothing else is more useful. */
const QUESTIONS: Record<SectionId, string> = {
  summary: "What are you building, who is it for, and what does it do?",
  diagram: "What are the main parts, and what talks to what?",
  data: "What data does it handle? Say if any of it is about customers or staff.",
  systems: "Which other systems does it read from or write to?",
  hosting: "Where will it run, and who looks after it?",
  security: "How do people sign in, and how is the data protected?",
  availability: "What happens if it goes down, and how fast does it need to be back?",
  cost: "What do you expect it to cost to build and run?",
  decisions: "What did you decide between, and why did you pick this way?",
  exceptions: "Does anything in it go against one of your standards?",
};

/** Another document an architect is likely to ask for, going by what this one says. */
function alsoNeeded(draft: DraftRow): DraftView["also"] {
  const has = covered([{ name: "design.md", text: wholeText(draft) }]);
  const named = (words: RegExp) =>
    draft.files.some((file) => words.test(file.name.replace(/[-_]/g, " ")));
  const also: DraftView["also"] = [];
  if (
    /\b(personal|customers?|patients?|members?|staff|employees?|health|biometric|date of birth|addresses|identity)\b/i.test(
      has.data ?? "",
    ) &&
    !named(/privacy|\bpia\b/i)
  ) {
    also.push({
      template: "privacy-assessment",
      why: "It handles people's details, so an architect is likely to ask for a privacy assessment.",
    });
  }
  const gone = has.exceptions?.trim() ?? "";
  if (
    gone &&
    gone !== NOT_KNOWN &&
    !/^(none|no\b|not |nothing|n\/a)/i.test(gone) &&
    !named(/exception|waiver/i)
  ) {
    also.push({
      template: "exception-request",
      why: "It asks for an exception, so an architect is likely to ask for an exception request.",
    });
  }
  return also;
}

/** What a draft's files become when they're first read. */
export interface Started {
  body: string;
  files: Submission["files"];
  pictures: boolean;
  unseen: string[];
}
export const startedFrom = (
  read: readonly DesignFile[],
): Omit<Started, "files"> => ({
  body: joined(read),
  pictures: read.some((each) => each.pictures),
  unseen: read.flatMap((each) => each.unseen ?? []),
});

const isId = (id: string) => z.uuid().safeParse(id).success;
const missing = () => new DesignRefused("missing", "No such draft.");

export function drafts(db: Db, terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING) {
  /** The person's own draft, held until the transaction ends. */
  async function own(tx: Db, who: Worker, id: string, hold = false): Promise<DraftRow> {
    const { rows } = isId(id)
      ? await tx.query<DraftRow>(
          `SELECT * FROM solution_drafts WHERE id = $1 AND org_id = $2 AND person_id = $3
            ${hold ? "FOR UPDATE" : ""}`,
          [id, who.orgId, who.id],
        )
      : { rows: [] };
    const draft = rows[0];
    // Someone who has left the team has left its work too.
    if (!draft || !who.teams.some((team) => team.id === draft.team_id)) throw missing();
    return draft;
  }

  async function asking(orgId: string): Promise<DraftView["asking"]> {
    const { running, hasModel } = await engineStatus(db);
    if (!running || !hasModel) return { open: false, says: NO_MODEL };
    const stop = await terms.stop(orgId);
    if (stop) return { open: false, says: stop };
    return (await budgetOf(db, orgId)).state === "reached"
      ? { open: false, says: "This month's AI budget is used up, so fill these in yourself." }
      : { open: true, says: null };
  }

  async function view(who: Worker, id: string): Promise<DraftView> {
    const draft = await own(db, who, id);
    const [turns, design, open, architect] = await Promise.all([
      db.query<{
        id: string;
        section: SectionId | null;
        said: string | null;
        status: "waiting" | "done" | "failed";
        answer: { wrote: SectionId[]; ask: string | null } | null;
        problem: string | null;
      }>("SELECT * FROM draft_turns WHERE draft_id = $1 ORDER BY asked_at, id", [draft.id]),
      draft.design_id
        ? db.query<{ id: string; name: string }>("SELECT id, name FROM designs WHERE id = $1", [
            draft.design_id,
          ])
        : null,
      asking(who.orgId),
      db.query<{ name: string }>(
        "SELECT p.name FROM project_teams t JOIN people p ON p.id = t.architect_id WHERE t.id = $1",
        [draft.team_id],
      ),
    ]);
    const has = covered([asFile(draft)]);
    const sections = OUTLINE.map((each): DraftSection => {
      const { id: section, heading, guide, needed } = each;
      const base = { id: section, heading, guide, needed };
      const inFile = has[section];
      if (inFile !== undefined) {
        return { ...base, state: "in-document", text: inFile, from: null, by: "document" };
      }
      const written = draft.sections[section];
      return written
        ? {
            ...base,
            state: written.ok ? "done" : "to-check",
            text: written.text,
            from: written.from,
            by: written.by,
          }
        : { ...base, state: "empty", text: null, from: null, by: null };
    });
    const found = foundIn(draft);
    const empty = sections.find((each) => each.state === "empty");
    const team = who.teams.find((each) => each.id === draft.team_id);
    return {
      id: draft.id,
      name: draft.name,
      team: {
        id: draft.team_id,
        name: team?.name ?? "",
        architect: architect.rows[0]?.name ?? null,
      },
      aiSystem: draft.ai_system,
      design: design?.rows[0] ?? null,
      files: draft.files.map((file) => file.name),
      pictures: draft.pictures && draft.files.length > 0,
      sections,
      found,
      turns: turns.rows.map((row) => ({
        id: row.id,
        section: row.section,
        said: row.said,
        status: row.status,
        wrote: row.answer?.wrote ?? [],
        ask: row.answer?.ask ?? null,
        problem: row.problem,
      })),
      next:
        (turns.rows.at(-1)?.status === "done" && turns.rows.at(-1)?.answer?.ask) ||
        (empty ? QUESTIONS[empty.id] : null),
      also: alsoNeeded(draft),
      asking: open,
      ready:
        !found.length &&
        !!draft.name.trim() &&
        sections.every((each) => each.state === "in-document" || each.state === "done"),
      updatedAt: new Date(draft.updated_at).toISOString(),
    };
  }

  const change = (
    who: Worker,
    id: string,
    work: (tx: Db, draft: DraftRow) => Promise<void>,
  ): Promise<DraftView> =>
    db
      .transaction(async (tx) => {
        await work(tx, await own(tx, who, id, true));
        await tx.query("UPDATE solution_drafts SET updated_at = now() WHERE id = $1", [id]);
      })
      .then(() => view(who, id));

  const saveSections = (tx: Db, id: string, sections: DraftRow["sections"]) =>
    tx.query("UPDATE solution_drafts SET sections = $2::jsonb WHERE id = $1", [
      id,
      secretJson(sections),
    ]);
  const audit = (tx: Db, who: Worker, action: string, detail: object) =>
    tx.query(
      "INSERT INTO audit_log (actor_id, org_id, action, detail) VALUES ($1, $2, $3, $4::jsonb)",
      [who.id, who.orgId, action, JSON.stringify(detail)],
    );

  return {
    view,
    asking,

    /** The person's drafts, newest first. */
    async list(who: Worker): Promise<{ id: string; name: string; left: number; at: string }[]> {
      const { rows } = await db.query<DraftRow>(
        `SELECT * FROM solution_drafts WHERE org_id = $1 AND person_id = $2 AND team_id = ANY($3::text[])
            AND (updated_at > created_at OR name <> '')
          ORDER BY updated_at DESC`,
        [who.orgId, who.id, who.teams.map((team) => team.id)],
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        left: gapsIn(row).length,
        at: new Date(row.updated_at).toISOString(),
      }));
    },

    /** Starts one, from files that have been read or from nothing. */
    async start(
      who: Worker,
      input: { name: string; teamId: string; aiSystem: boolean; designId: string | null },
      from: Started,
    ): Promise<string> {
      return db.transaction(async (tx) => {
        await tx.query("SELECT 1 FROM people WHERE id = $1 FOR UPDATE", [who.id]);
        // Opening the page twice doesn't make two: one with nothing in it yet is used again.
        if (!from.body && !input.designId && !input.name) {
          const { rows: blank } = await tx.query<{ id: string }>(
            `SELECT d.id FROM solution_drafts d
              WHERE d.person_id = $1 AND d.org_id = $2 AND d.team_id = $3 AND d.design_id IS NULL
                AND d.name = '' AND d.files = '[]' AND d.sections = '{}'
                AND d.created_at = d.updated_at
              LIMIT 1`,
            [who.id, who.orgId, input.teamId],
          );
          if (blank[0]) return blank[0].id;
        }
        const { rows: has } = await tx.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM solution_drafts WHERE person_id = $1 AND org_id = $2",
          [who.id, who.orgId],
        );
        if ((has[0]?.n ?? 0) >= MAX_DRAFTS) {
          throw new DesignRefused(
            "too-many",
            `You have ${String(MAX_DRAFTS)} drafts on the go. Send one or delete one first.`,
          );
        }
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO solution_drafts
             (org_id, person_id, team_id, design_id, name, ai_system, body, files, pictures, unseen)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb) RETURNING id`,
          [
            who.orgId,
            who.id,
            input.teamId,
            input.designId,
            input.name,
            input.aiSystem,
            secret(from.body),
            JSON.stringify(from.files),
            from.pictures,
            secretJson(from.unseen),
          ],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The draft wasn't saved");
        return id;
      });
    },

    rename: (who: Worker, id: string, to: { name: string; teamId: string; aiSystem: boolean }) =>
      change(who, id, async (tx, draft) => {
        // The next version of a design keeps the design's own name and team.
        if (draft.design_id) return;
        await tx.query(
          "UPDATE solution_drafts SET name = $2, team_id = $3, ai_system = $4 WHERE id = $1",
          [id, to.name, to.teamId, to.aiSystem],
        );
      }),

    /** The person's word on a section: what it says, that Desk's is right, or that it isn't known. */
    write: (
      who: Worker,
      id: string,
      section: SectionId,
      input: { text: string } | { right: true } | { notKnown: true } | { picture: true } | { again: true },
    ) =>
      change(who, id, async (tx, draft) => {
        if (covered([asFile(draft)])[section] !== undefined) {
          throw new DesignRefused("wrong", "That section is in your document already.");
        }
        const now = draft.sections[section];
        const sections = { ...draft.sections };
        if ("text" in input) {
          const same = now?.text === input.text;
          sections[section] = {
            text: input.text,
            from: same ? (now.from ?? null) : null,
            by: same ? now.by : "person",
            ok: true,
          };
        } else if ("right" in input) {
          if (!now) throw new DesignRefused("wrong", "There's nothing written there yet.");
          sections[section] = { ...now, ok: true };
        } else if ("again" in input) {
          if (now) sections[section] = { ...now, ok: false };
        } else if ("picture" in input) {
          if (section !== "diagram" || !draft.pictures) {
            throw new DesignRefused("wrong", "There's no picture in your files.");
          }
          sections.diagram = { text: PICTURE, from: null, by: "person", ok: true };
        } else {
          if (OUTLINE.find((each) => each.id === section)?.needed) {
            throw new DesignRefused("wrong", "A review can't start without this one.");
          }
          sections[section] = { text: NOT_KNOWN, from: null, by: "person", ok: true };
        }
        await saveSections(tx, id, sections);
      }),

    /**
     * Sorts out what looks like a password or someone's details: takes it out everywhere, or records
     * that the person says it isn't one. The files it was in go too, so no copy of it is kept.
     */
    settle: (who: Worker, id: string, ids: readonly string[], how: "remove" | "fine") =>
      change(who, id, async (tx, draft) => {
        const about = foundIn(draft).filter((each) => ids.includes(each.id));
        if (!about.length) return;
        const kinds = about.map((each) => each.kind);
        const at = { draft: id, kinds };
        if (how === "fine") {
          await tx.query("UPDATE solution_drafts SET cleared = cleared || $2::text[] WHERE id = $1", [
            id,
            about.map((each) => each.id),
          ]);
          await audit(tx, who, "draft.false-alarm", at);
          return;
        }
        const gone = about.map((each) => each.id);
        const cut = (text: string) => withoutSensitive(text, gone);
        const sections: DraftRow["sections"] = Object.fromEntries(
          Object.entries(draft.sections).map(([key, each]) => [
            key,
            { ...each, text: cut(each.text), from: each.from && cut(each.from) },
          ]),
        );
        const inFiles = sensitive(draft.body).some((each) => gone.includes(each.id));
        // The picture was in a file that's no longer kept.
        if (inFiles && draft.sections.diagram?.text === PICTURE) delete sections.diagram;
        await saveSections(tx, id, sections);
        await tx.query(
          "UPDATE solution_drafts SET body = $2, unseen = $3::jsonb, files = $4::jsonb WHERE id = $1",
          [
            id,
            secret(cut(draft.body)),
            secretJson(draft.unseen.map(cut)),
            JSON.stringify(inFiles ? [] : draft.files),
          ],
        );
        const { rows } = await tx.query<{ id: string; said: string }>(
          "SELECT id, said FROM draft_turns WHERE draft_id = $1 AND said IS NOT NULL",
          [id],
        );
        for (const each of rows) {
          await tx.query("UPDATE draft_turns SET said = $2 WHERE id = $1", [
            each.id,
            secret(cut(each.said)),
          ]);
        }
        await audit(tx, who, "draft.removed", at);
      }),

    /** Asks Desk to write one section, or every gap, from the document and what the person says. */
    async ask(
      who: Worker,
      id: string,
      input: { section: SectionId | null; said: string | null },
    ): Promise<DraftView> {
      const open = await asking(who.orgId);
      if (!open.open) throw new DesignRefused("no-engine", open.says ?? NO_MODEL);
      // Said here, before it's kept: it would go to the model as it is.
      const [slip] = sensitive(input.said ?? "");
      if (slip) {
        throw new DesignRefused(
          "wrong",
          `${slip.says} (${slip.shown}) is in what you wrote. Take it out, and send it again.`,
        );
      }
      return change(who, id, async (tx, draft) => {
        if (foundIn(draft).length) {
          throw new DesignRefused(
            "not-ready",
            "Sort out what was found in your document first. Nothing goes to the AI until then.",
          );
        }
        const { rows } = await tx.query<{ all: number; waiting: number }>(
          `SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
             FROM draft_turns WHERE draft_id = $1`,
          [id],
        );
        if (rows[0]?.waiting) throw new DesignRefused("not-ready", "Desk is still writing.");
        if ((rows[0]?.all ?? 0) >= MAX_TURNS) {
          throw new DesignRefused("too-many", "That's as much as Desk can write for one design.");
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          "INSERT INTO draft_turns (draft_id, org_id, section, said) VALUES ($1, $2, $3, $4) RETURNING id",
          [id, who.orgId, input.section, secret(input.said)],
        );
        await enqueue(tx, { orgId: who.orgId, kind: DRAFT_TURN, ref: saved[0]?.id ?? "" });
      });
    },

    /** The document as it stands, to download. */
    async document(who: Worker, id: string): Promise<{ name: string; text: string }> {
      const draft = await own(db, who, id);
      const text = wholeText(draft);
      const titled = /^\s{0,3}#\s/.test(text) ? text : `# ${draft.name || "Solution design"}\n\n${text}`;
      return { name: draft.name || "Solution design", text: `${titled.trim()}\n` };
    },

    /** What goes for review, once every section is right. */
    async submission(
      who: Worker,
      id: string,
    ): Promise<{ draft: DraftRow; text: string; steering: Steering[] }> {
      const draft = await own(db, who, id);
      if (!(await view(who, id)).ready) {
        throw new DesignRefused("not-ready", "Check every section first. Some still need you.");
      }
      const text = wholeText(draft, "ok");
      return { draft, text, steering: steering(text, draft.unseen) };
    },

    /** Gone once it's sent, or when the person throws it away. */
    async remove(who: Worker, id: string): Promise<void> {
      const draft = await own(db, who, id);
      await db.query("DELETE FROM solution_drafts WHERE id = $1", [draft.id]);
    },
  };
}
