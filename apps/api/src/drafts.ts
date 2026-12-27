import {
  above,
  changedAll,
  changedBack,
  type CopyChange,
  covered,
  documentIn,
  isThereOnce,
  LEFT_OUT,
  looksLikeDesign,
  pieces,
  NEEDED,
  DESIGN_LIMITS,
  type DesignFile,
  joined,
  NOT_KNOWN,
  OUTLINE,
  type SectionId,
  gate as stopsIn,
  type Marking,
  type Stop,
  type Steering,
  steering,
  outlineOf,
  templateById,
  templateOf,
  tooLong,
  sectionSet,
  sectionText,
  withoutStops,
  withSections,
} from "@arch-desk/checks";
import { z } from "zod";
import { budgetOf } from "./budget.ts";
import type { Db } from "./db.ts";
import { DesignRefused, sha256, type Submission } from "./designs.ts";
import {
  type Choice,
  CHOICES,
  EXAMPLES,
  HINTS,
  drawnFrom,
  QUESTIONS,
  suggested,
  type Suggestion,
} from "./gap-help.ts";
import { inputGate } from "./gate.ts";
import { feedback } from "./feedback.ts";
import { engineStatus, enqueue } from "./jobs.ts";
import { ASKS_NOTHING, type ProviderTerms } from "./provider-terms.ts";
import { type ItemState, resolving, toConfirm, type ToResolve } from "./resolve.ts";
import { DETAILS, type Rewrite, type Rewritten } from "./rewrite.ts";
import type { Worker } from "./roles.ts";
import { rules } from "./rules.ts";
import { secret, secretJson } from "./vault.ts";

// Solution designs on their way to a review. Files or a chat start one, code finds which sections of
// the template are missing, and the person fills only those, with Desk's help if they want it. A
// draft is its owner's until it's sent, and they can share it with others on its team.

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
  /** Who wrote it or said it's right last. */
  who?: string;
}

/** What the check before sending said, and which words it read. */
export interface Checked {
  of: string;
  points: {
    rule: string;
    ruleName: string;
    title: string;
    /** The words it's about, or null when something isn't there. */
    quote: string | null;
    why: string;
    fix: string;
  }[];
}

/** An edited copy that came back: the version it was copied from, and what they changed in it. */
export interface Returned {
  from: number;
  /** The version it was put into, the latest at the time. */
  latest: number;
  /** "use" is whose words are in the draft. Null is theirs too, until they pick, on a clash. */
  changes: (CopyChange & { use: "mine" | "theirs" | null })[];
}

/** A document that supports the design, and its words. */
export interface Supporting {
  name: string;
  text: string;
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
  buried: string[];
  marking: Marking | null;
  /** What was added to back it up, once the draft was open. */
  supporting: Supporting[];
  sections: Partial<Record<SectionId, Written>>;
  cleared: string[];
  items: Partial<Record<string, ItemState>>;
  rewrite: Rewrite | null;
  returned: Returned | null;
  reused_id: string | null;
  reused_version: number | null;
  /** The version of the template it's in, or null when it's in none. */
  template: string | null;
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
  /** How it came out of the document that was sent: where from, and whether the words changed. */
  was: { under: string[]; moved: boolean; reworded: boolean } | null;
  /** Who else on the draft had the last word on it, or null when it was this person. */
  changedBy: string | null;
  /** Until it's accepted: what to ask, choices to tap, and what the documents say already. */
  help: {
    question: string;
    hint: string | null;
    example: string | null;
    choices: readonly Choice[];
    suggested: Suggestion | null;
  } | null;
}

export interface DraftView {
  id: string;
  name: string;
  /** `architect` is the reviewer who looks after the team, when there is one. */
  team: { id: string; name: string; architect: string | null };
  aiSystem: boolean;
  /** The design this is the next version of. */
  design: { id: string; name: string } | null;
  /** What it was started from. */
  files: string[];
  /** What was added to back it up. */
  supporting: string[];
  /** A diagram could be one of the pictures in the files. */
  pictures: boolean;
  sections: DraftSection[];
  /** The open findings on the version before, most serious first. */
  resolve: ToResolve[];
  /** Who has it open to them. `mine` is the person who started it: they share it, send it and delete it. */
  sharing: {
    mine: boolean;
    by: { id: string; name: string };
    with: { id: string; name: string }[];
    /** Others on the team who could be added. Empty for anyone but the person who started it. */
    others: { id: string; name: string }[];
  };
  /** Who on the team can be asked. */
  people: { id: string; name: string }[];
  /** What Desk did with the document that was sent, or null when it hasn't written it again. */
  rewrite: {
    /** The template's version it's in now. */
    template: string | null;
    left: { at: number; under: string | null; text: string; why: string; look: boolean }[];
  } | null;
  /** The signed design it was started from. */
  reused: { id: string; name: string; version: number } | null;
  /** The last private check. `stale` says the words have changed since. */
  check: {
    status: "waiting" | "done" | "failed";
    problem: string | null;
    points: Checked["points"];
    stale: boolean;
  } | null;
  /** What they changed in a copy they took away, when this is one that came back. */
  returned: Returned | null;
  /** Desk could write it into the template: it's still in the layout it came in. */
  canRewrite: boolean;
  /** What was uploaded doesn't read like a design, and nobody has said that it is one yet. */
  doubt: boolean;
  /** What has to be sorted out before anything goes to the AI. */
  found: Stop[];
  /** The last thing Desk was asked, and what it said. */
  turns: {
    id: string;
    section: SectionId | null;
    /** The finding it was about, when it was about one. */
    finding: string | null;
    said: string | null;
    status: "waiting" | "done" | "failed";
    wrote: SectionId[];
    ask: string | null;
    /** What it said back, when they asked something. */
    reply: string | null;
    problem: string | null;
    /** It writes the whole document into the template. How far it's got, while it's working. */
    rewrites: boolean;
    progress: { done: number; of: number } | null;
  }[];
  /** What to answer next in the chat, or null once every section has something in it. */
  next: string | null;
  /** Other documents that would help, by their template. */
  also: { template: "privacy-assessment" | "exception-request"; why: string }[];
  /** Whether Desk can write now, or why not. */
  asking: { open: boolean; says: string | null };
  /** Whether a model can write a section from a note, or suggest one (draft-help.ts). */
  writingHelp: boolean;
  /** Every section is in the files, or the person has said it's right. */
  ready: boolean;
  updatedAt: string;
}

/** The most of one left out part the page is sent. The rest is in the original. */
const GLIMPSE = 600;
/** These need a look: nobody decided to leave them out. */
const LOOK = ["unplaced", "shortened", "hidden"];
const NO_MODEL = "The desk can't write for you right now, so fill these in yourself.";
const PICTURE = "The diagram is a picture in the attached file.";

const asFile = (draft: Pick<DraftRow, "body">): DesignFile => ({
  name: "design.md",
  text: draft.body,
});
/** The sections the files didn't have, and nobody has said are right yet. */
export const gapsIn = (draft: Pick<DraftRow, "body" | "sections" | "template">): SectionId[] => {
  const has = covered([asFile(draft)]);
  return outlineFor(draft)
    .filter(({ id }) => has[id] === undefined && !draft.sections[id]?.ok)
    .map(({ id }) => id);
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

/** A document with its headings two levels down, so none of them is taken for one of the design's. */
function lowered(text: string): string {
  let code = false;
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) code = !code;
      return code
        ? line
        : line.replace(
            /^(\s{0,3})(#{1,6})(?=\s)/,
            (_, space: string, marks: string) => space + "#".repeat(Math.min(6, marks.length + 2)),
          );
    })
    .join("\n");
}
/** The design, then each supporting document under its own heading. */
export const withSupporting = (text: string, supporting: readonly Supporting[]) =>
  [
    text.trim(),
    ...supporting.map((each) => `## Supporting document: ${each.name}\n\n${lowered(each.text)}`),
  ].join("\n\n");

/** Where a section's words were in the document that was sent. */
function cameFrom(rewrite: Rewrite | null, id: SectionId): DraftSection["was"] {
  const now = rewrite?.sections[id];
  if (!rewrite || !now) return null;
  const all = pieces(rewrite.original);
  const heading = OUTLINE.find((each) => each.id === id)?.heading ?? "";
  const under = now.pieces.flatMap((at) => all[at]?.under.at(-1) ?? []);
  const own = (at: number) =>
    all[at]?.under.some((each) => each.toLowerCase() === heading.toLowerCase());
  return {
    under: [...new Set(under)],
    moved: !now.pieces.every(own),
    reworded: now.reworded,
  };
}

/** What a finding's fix is found in, and goes into: the document, or its sections as one. */
export const fixedIn = (draft: Pick<DraftRow, "body" | "sections">) =>
  draft.body || wholeText(draft, "ok");

/** The version of the template a document says it follows. */
const templateIn = (text: string) => {
  const template = templateOf(text);
  return template?.id === "solution-design" ? template.version : null;
};
/** The sections of the version a draft is written in, or of the one in use now. */
const outlineFor = (draft: Pick<DraftRow, "body" | "template">) => {
  const version = draft.template ?? templateIn(draft.body);
  const template = version ? templateById("solution-design", version) : undefined;
  return template ? outlineOf(template) : OUTLINE;
};
/** What a document calls itself, or nothing when that's only what kind of document it is. */
export function titleIn(text: string): string {
  const title = /^\s{0,3}#\s+(\S.*)$/m.exec(text.replace(/```[\s\S]*?(```|$)/g, ""))?.[1] ?? "";
  const words = title
    .replace(/[*_`#]/g, "")
    .replace(
      /^(solution design|solution architecture|sd|sad)( document)?\s*(?:[:,-]\s*|(?:for|of)\s+|$)/i,
      "",
    )
    .trim();
  return /^(design|readme|summary|background|overview|introduction)?$|[<>[\]]/i.test(words)
    ? ""
    : words.slice(0, 300);
}

/** The title table's row with this name, given a new value. */
const withRow = (text: string, name: string, value: string) =>
  text.replace(new RegExp(`^(\\|\\s*${name}\\s*\\|)[^|\\n]*\\|`, "m"), `$1 ${value} |`);
const today = () =>
  new Date().toLocaleDateString("en-AU", { dateStyle: "long", timeZone: "Australia/Sydney" });

const foundIn = (draft: DraftRow) =>
  stopsIn(wholeText(draft), draft.unseen, draft.buried).filter(
    (each) => !draft.cleared.includes(each.id),
  );

/** Another document a reviewer is likely to ask for, going by what this one says. */
function alsoNeeded(draft: DraftRow): DraftView["also"] {
  const has = covered([{ name: "design.md", text: wholeText(draft) }]);
  const named = (words: RegExp) =>
    [...draft.files, ...draft.supporting].some((file) =>
      words.test(file.name.replace(/[-_]/g, " ")),
    );
  const also: DraftView["also"] = [];
  if (
    /\b(personal|customers?|patients?|members?|staff|employees?|health|biometric|date of birth|addresses|identity)\b/i.test(
      has.data ?? "",
    ) &&
    !named(/privacy|\bpia\b/i)
  ) {
    also.push({
      template: "privacy-assessment",
      why: "It handles people's details, so a reviewer is likely to ask for a privacy assessment.",
    });
  }
  const said = has.exceptions?.trim() ?? "";
  // A tapped answer comes after its label, so it's the answer that says whether there are any.
  const gone = /\*\*Standards it can't meet:\*\*\s*(.+)/.exec(said)?.[1] ?? said;
  if (
    gone &&
    gone !== NOT_KNOWN &&
    !/^(none|no\b|not |nothing|n\/a)/i.test(gone) &&
    !named(/exception|waiver/i)
  ) {
    also.push({
      template: "exception-request",
      why: "It asks for an exception, so a reviewer is likely to ask for an architecture exception request.",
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
  buried: string[];
  marking: Marking | null;
  returned?: Returned;
  /** What earlier phases already say. Each part is marked to check. */
  sections?: Partial<Record<SectionId, string>>;
}
export const startedFrom = (
  read: readonly DesignFile[],
): Omit<Started, "files" | "marking" | "returned" | "sections"> => ({
  body: joined(read),
  pictures: read.some((each) => each.pictures),
  unseen: read.flatMap((each) => each.unseen ?? []),
  buried: read.flatMap((each) => each.buried ?? []),
});

/** SQL: this person started draft `d`, or it's shared with them. */
const OPENS = (person: string) =>
  `(d.person_id = ${person} OR EXISTS
     (SELECT 1 FROM draft_people s WHERE s.draft_id = d.id AND s.person_id = ${person}))`;
/** SQL: person `p` is on this team, and writes its designs. */
const WRITES_FOR = (team: string, org: string) =>
  `(EXISTS (SELECT 1 FROM project_team_members m WHERE m.team_id = ${team} AND m.person_id = p.id)
    AND EXISTS (SELECT 1 FROM person_roles r
                 WHERE r.person_id = p.id AND r.org_id = ${org} AND r.role = 'project_team'))`;

const isId = (id: string) => z.uuid().safeParse(id).success;
const missing = () =>
  new DesignRefused(
    "missing",
    "That draft isn't here any more. It's been submitted or deleted, or it isn't shared with you now.",
  );

/** A question someone on the team passed to this person. */
export interface Asked {
  id: string;
  title: string;
  question: string;
  by: string;
  design: string;
  at: string;
}

/** The sections hold the document from now on. How it came is kept beside them. */
export async function keepRewrite(
  tx: Db,
  id: string,
  texts: Rewritten["texts"],
  rewrite: Rewrite,
): Promise<void> {
  // Sorted from something that didn't read like a design, each one is theirs to check first.
  const ok = looksLikeDesign(rewrite.original);
  const sections: DraftRow["sections"] = Object.fromEntries(
    Object.entries(texts).map(([key, text]) => [
      key,
      { text, from: null, by: "desk" as const, ok },
    ]),
  );
  await tx.query(
    `UPDATE solution_drafts
        SET body = '', sections = $2::jsonb, rewrite = $3::jsonb, template = $4, updated_at = now()
      WHERE id = $1`,
    [
      id,
      secretJson(sections),
      secretJson(rewrite),
      templateById("solution-design")?.version ?? null,
    ],
  );
}

export type Drafts = ReturnType<typeof drafts>;

export function drafts(
  db: Db,
  terms: Pick<ProviderTerms, "stop"> = ASKS_NOTHING,
  /** Whether a model writes, not rules in code. */
  writes: (who: Worker) => boolean = () => false,
) {
  const resolve = resolving(db);
  const gate = inputGate(db);

  /** A draft they started or that's shared with them. With `hold`, held until the transaction ends. */
  async function own(tx: Db, who: Worker, id: string, hold = false): Promise<DraftRow> {
    const { rows } = isId(id)
      ? await tx.query<DraftRow>(
          `SELECT * FROM solution_drafts d WHERE id = $1 AND org_id = $2 AND ${OPENS("$3")}
            ${hold ? "FOR UPDATE" : ""}`,
          [id, who.orgId, who.id],
        )
      : { rows: [] };
    const draft = rows[0];
    // Someone who has left the team has left its work too.
    if (!draft || !who.teams.some((team) => team.id === draft.team_id)) throw missing();
    return draft;
  }

  /** For what only the person who started it can do. */
  function onlyStarter(who: Worker, draft: DraftRow, what: string) {
    if (draft.person_id !== who.id) {
      throw new DesignRefused("wrong", `Only the person who started this draft can ${what}.`);
    }
  }

  /** Who started it, who it's shared with, and who else on its team works on designs. */
  async function sharing(who: Worker, draft: DraftRow): Promise<DraftView["sharing"]> {
    const { rows } = await db.query<{ id: string; name: string; on_it: boolean }>(
      `SELECT p.id, p.name,
              EXISTS (SELECT 1 FROM draft_people s WHERE s.draft_id = $1 AND s.person_id = p.id) AS on_it
         FROM people p
        WHERE p.id = $2 OR ${WRITES_FOR("$3", "$4")}
        ORDER BY p.name, p.id`,
      [draft.id, draft.person_id, draft.team_id, draft.org_id],
    );
    const mine = draft.person_id === who.id;
    const named = ({ id, name }: { id: string; name: string }) => ({ id, name });
    const rest = rows.filter((each) => each.id !== draft.person_id);
    return {
      mine,
      by: {
        id: draft.person_id,
        name: rows.find((each) => each.id === draft.person_id)?.name ?? "",
      },
      with: rest.filter((each) => each.on_it).map(named),
      others: mine ? rest.filter((each) => !each.on_it).map(named) : [],
    };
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
    const [turns, design, reused, open, architect, items, people, shared] = await Promise.all([
      db.query<{
        id: string;
        section: SectionId | null;
        finding: string | null;
        said: string | null;
        status: "waiting" | "done" | "failed";
        answer: {
          wrote?: SectionId[];
          ask?: string | null;
          reply?: string | null;
          done?: number;
          of?: number | string;
          points?: Checked["points"];
        } | null;
        rewrites: boolean;
        checks: boolean;
        problem: string | null;
      }>("SELECT * FROM draft_turns WHERE draft_id = $1 ORDER BY asked_at, id", [draft.id]),
      draft.design_id
        ? db.query<{ id: string; name: string }>("SELECT id, name FROM designs WHERE id = $1", [
            draft.design_id,
          ])
        : null,
      draft.reused_id
        ? db.query<{ id: string; name: string }>("SELECT id, name FROM designs WHERE id = $1", [
            draft.reused_id,
          ])
        : null,
      asking(who.orgId),
      db.query<{ name: string }>(
        "SELECT p.name FROM project_teams t JOIN people p ON p.id = t.architect_id WHERE t.id = $1",
        [draft.team_id],
      ),
      resolve.list(who, draft),
      db.query<{ id: string; name: string }>(
        `SELECT p.id, p.name FROM project_team_members m JOIN people p ON p.id = m.person_id
          WHERE m.team_id = $1 AND p.id <> $2 ORDER BY p.name`,
        [draft.team_id, who.id],
      ),
      sharing(who, draft),
    ]);
    const others = [shared.by, ...shared.with, ...people.rows].filter((each) => each.id !== who.id);
    // The check has a card of its own, so it isn't part of the conversation.
    // It's private to the person who started the draft, so nobody it's shared with sees it.
    const checked = shared.mine ? turns.rows.filter((row) => row.checks).at(-1) : undefined;
    turns.rows = turns.rows.filter((row) => !row.checks);
    const has = covered([asFile(draft)]);
    const found = foundIn(draft);
    const systems = has.systems ?? draft.sections.systems?.text;
    const leftOut = (draft.rewrite?.left ?? []).map(({ under, text }) => ({
      ...{ name: under ?? "Your document", text },
    }));
    const without = (section: SectionId): DraftRow["sections"] =>
      Object.fromEntries(Object.entries(draft.sections).filter(([each]) => each !== section));
    const helpWith = (section: SectionId): DraftSection["help"] => ({
      question: QUESTIONS[section],
      hint: HINTS[section] ?? null,
      example: EXAMPLES[section] ?? null,
      choices: CHOICES[section] ?? [],
      suggested:
        section === "diagram"
          ? systems
            ? drawnFrom(draft.name, systems)
            : null
          : // Never from its own words, only from the rest of the design.
            suggested(section, wholeText({ body: draft.body, sections: without(section) }), [
              ...leftOut,
              ...draft.supporting,
            ]),
    });
    const sections = outlineFor(draft).map((each): DraftSection => {
      const { id: section, heading, guide, needed } = each;
      const by = draft.sections[section]?.who;
      const changedBy = others.find((each) => each.id === by)?.name ?? null;
      const base = { id: section, heading, guide, needed, changedBy };
      const inFile = has[section];
      if (inFile !== undefined) {
        return {
          ...{ ...base, state: "in-document", text: inFile },
          ...{ from: null, by: "document", was: null, help: null },
        };
      }
      const written = draft.sections[section];
      return written
        ? {
            ...base,
            state: written.ok ? "done" : "to-check",
            text: written.text,
            from: written.from,
            by: written.by,
            was: cameFrom(draft.rewrite, section),
            help: written.ok ? null : helpWith(section),
          }
        : {
            ...{ ...base, state: "empty", text: null, from: null, by: null, was: null },
            help: helpWith(section),
          };
    });
    const empty = sections.find((each) => each.state === "empty");
    const team = who.teams.find((each) => each.id === draft.team_id);
    const canRewrite =
      open.open &&
      !draft.returned &&
      !found.length &&
      !!draft.body.trim() &&
      // One in an older version of the template can be written into this one.
      templateIn(draft.body) !== templateById("solution-design")?.version &&
      !items.some((each) => each.is === "done") &&
      turns.rows.at(-1)?.status !== "waiting";
    const doubt =
      canRewrite &&
      !draft.design_id &&
      !turns.rows.some((row) => row.rewrites) &&
      !looksLikeDesign(draft.body);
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
      files: draft.files
        .map((file) => file.name)
        .filter((name) => !draft.supporting.some((each) => each.name === name)),
      supporting: draft.supporting.map((each) => each.name),
      pictures: draft.pictures && draft.files.length > 0,
      sections,
      resolve: items,
      sharing: shared,
      people: people.rows,
      rewrite: draft.rewrite && {
        template: draft.template,
        left: draft.rewrite.left.map((each) => ({
          at: each.at,
          under: each.under,
          text: each.text.length > GLIMPSE ? `${each.text.slice(0, GLIMPSE)}…` : each.text,
          why: LEFT_OUT[each.why],
          look: LOOK.includes(each.why),
        })),
      },
      reused: reused?.rows[0] ? { ...reused.rows[0], version: draft.reused_version ?? 1 } : null,
      check: checked
        ? {
            status: checked.status,
            problem: checked.problem,
            points: checked.answer?.points ?? [],
            stale:
              checked.status === "done" &&
              checked.answer?.of !==
                sha256(withSupporting(wholeText(draft, "ok"), draft.supporting)),
          }
        : null,
      returned: draft.returned,
      canRewrite,
      doubt,
      found,
      turns: turns.rows.map((row) => ({
        id: row.id,
        section: row.section,
        finding: row.finding,
        said: row.said,
        status: row.status,
        wrote: row.answer?.wrote ?? [],
        ask: row.answer?.ask ?? null,
        reply: row.answer?.reply ?? null,
        problem: row.problem,
        rewrites: row.rewrites,
        progress:
          row.status === "waiting" && typeof row.answer?.of === "number"
            ? { done: row.answer.done ?? 0, of: row.answer.of }
            : null,
      })),
      next:
        (turns.rows.at(-1)?.status === "done" && turns.rows.at(-1)?.answer?.ask) ||
        (empty ? QUESTIONS[empty.id] : null),
      also: alsoNeeded(draft),
      asking: open,
      writingHelp: writes(who) && open.open,
      ready:
        !found.length &&
        !doubt &&
        !!draft.name.trim() &&
        !draft.returned?.changes.some((each) => each.clash && !each.use) &&
        sections.every(
          (each) =>
            each.state === "in-document" ||
            each.state === "done" ||
            // It had its review without this one, so it can go again without it.
            (draft.design_id !== null && each.state === "empty" && !each.needed),
        ),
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

  /** The finding, when it's still open on the version before this draft. */
  const openItem = async (tx: Db, who: Worker, draft: DraftRow, id: string) =>
    (await resolving(tx).list(who, draft)).find((each) => each.id === id) ?? null;

  /** Refused while anything in it can't go to the AI, or Desk is busy with it. */
  async function clearToAsk(tx: Db, who: Worker, draft: DraftRow): Promise<void> {
    // An administrator may have lowered the limit since it was uploaded.
    const marked = await gate.whyMarked(who.orgId, draft.marking, tx);
    if (marked) throw new DesignRefused("wrong", marked);
    if (foundIn(draft).length) {
      throw new DesignRefused(
        "not-ready",
        "Sort out what was found in your document first. Nothing goes to the AI until then.",
      );
    }
    const { rows } = await tx.query<{ all: number; waiting: number }>(
      `SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
         FROM draft_turns WHERE draft_id = $1`,
      [draft.id],
    );
    if (rows[0]?.waiting) throw new DesignRefused("not-ready", "Desk is still writing.");
    if ((rows[0]?.all ?? 0) >= MAX_TURNS) {
      throw new DesignRefused("too-many", "That's as much as the desk can write for one design.");
    }
  }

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

  /** The whole document, in the template when it's written in one. */
  function finished(draft: DraftRow, who: Worker, text: string, version: number, status?: string) {
    const template = draft.body
      ? undefined
      : templateById("solution-design", draft.template ?? undefined);
    const name = draft.name || "Untitled solution";
    if (!template) {
      // The version before, in the template already. Only what its table says about it is new.
      if (templateIn(text)) {
        const [first = "", ...rest] = text.split(/^(?=## )/m);
        const dated = withRow(withRow(first, "Version", String(version)), "Date", today());
        return [withRow(dated, "Author", who.name), ...rest].join("");
      }
      return /^\s{0,3}#\s/.test(text) ? text : `# ${name}\n\n${text}`;
    }
    const known = Object.entries(DETAILS).flatMap(([key, label]) => {
      const value = draft.rewrite?.details[key as keyof typeof DETAILS];
      return value ? [[label, value] as const] : [];
    });
    return documentIn(
      template,
      name,
      [
        ["Version", String(version)],
        ...(status ? [["Status", status] as const] : []),
        ["Date", today()],
        ["Author", who.name],
        ...known,
      ],
      text,
    );
  }
  const nextVersion = async (draft: DraftRow) => {
    if (!draft.design_id) return 1;
    const { rows } = await db.query<{ n: number }>(
      "SELECT max(version)::int AS n FROM design_versions WHERE design_id = $1",
      [draft.design_id],
    );
    return (rows[0]?.n ?? 0) + 1;
  };

  return {
    view,
    asking,

    /** The drafts they can open, newest first. */
    async list(who: Worker): Promise<
      {
        id: string;
        name: string;
        left: number;
        toResolve: number;
        /** The design it's the next version of. */
        of: string | null;
        /** Who shared it with them, or null when they started it. */
        by: string | null;
        at: string;
      }[]
    > {
      const { rows } = await db.query<DraftRow & { by: string }>(
        `SELECT d.*, p.name AS by FROM solution_drafts d JOIN people p ON p.id = d.person_id
          WHERE d.org_id = $1 AND ${OPENS("$2")} AND d.team_id = ANY($3::text[])
            AND (d.updated_at > d.created_at OR d.name <> '')
          ORDER BY d.updated_at DESC`,
        [who.orgId, who.id, who.teams.map((team) => team.id)],
      );
      return Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          name: row.name,
          // The next version of a design that had its review only owes what a review needs.
          left: gapsIn(row).filter((each) => !row.design_id || NEEDED.includes(each)).length,
          toResolve: (await resolve.list(who, row)).filter((each) => each.is !== "done").length,
          of: row.design_id,
          by: row.person_id === who.id ? null : row.by,
          at: new Date(row.updated_at).toISOString(),
        })),
      );
    },

    /** The files a version came in, which the next one keeps until it's given new ones. */
    async filesOf(designId: string, version: number): Promise<Submission["files"]> {
      const { rows } = await db.query<Submission["files"][number]>(
        "SELECT name, sha256, bytes FROM design_files WHERE design_id = $1 AND version = $2",
        [designId, version],
      );
      return rows;
    },

    /** The one they have on the go for this design. */
    async openFor(who: Worker, designId: string): Promise<string | null> {
      const { rows } = await db.query<{ id: string }>(
        `SELECT id FROM solution_drafts d
          WHERE org_id = $1 AND ${OPENS("$2")} AND design_id = $3 AND team_id = ANY($4::text[])
          ORDER BY person_id = $2 DESC, updated_at DESC LIMIT 1`,
        [who.orgId, who.id, designId, who.teams.map((team) => team.id)],
      );
      return rows[0]?.id ?? null;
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
        const stops = stopsIn(from.body, from.unseen, from.buried);
        const { rows } = await tx.query<{ id: string }>(
          `INSERT INTO solution_drafts
             (org_id, person_id, team_id, design_id, name, ai_system, body, files, pictures, unseen, buried,
              marking, returned, sections)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12, $13::jsonb,
                   $14::jsonb)
           RETURNING id`,
          [
            who.orgId,
            who.id,
            input.teamId,
            input.designId,
            // A file such as design.md says nothing, so its own title names it. Not while something in
            // it has to be sorted out first: that could be in the title.
            input.name || (stops.length ? "" : titleIn(from.body)),
            input.aiSystem,
            secret(from.body),
            JSON.stringify(from.files),
            from.pictures,
            secretJson(from.unseen),
            secretJson(from.buried),
            from.marking,
            from.returned ? secretJson(from.returned) : null,
            secretJson(
              Object.fromEntries(
                Object.entries(from.sections ?? {}).map(([id, text]): [string, Written] => [
                  id,
                  { text, from: null, by: "desk", ok: false },
                ]),
              ),
            ),
          ],
        );
        const id = rows[0]?.id;
        if (!id) throw new Error("The draft wasn't saved");
        // The person sorts these out in the draft. Until they do, no model reads it.
        await gate.record(who, "upload", stops, "stopped", tx);
        return id;
      });
    },

    /** Adds documents that back the design up. The design's own sections stay as they are. */
    support: (
      who: Worker,
      id: string,
      read: readonly DesignFile[],
      files: Submission["files"],
      marking: Marking | null,
    ) =>
      change(who, id, async (tx, draft) => {
        if (files.some((file) => draft.files.some((each) => each.name === file.name))) {
          throw new DesignRefused("wrong", "There's a file with that name already.");
        }
        if (draft.files.length + files.length > DESIGN_LIMITS.files) {
          throw new DesignRefused(
            "too-many",
            `A design can have ${String(DESIGN_LIMITS.files)} files at most.`,
          );
        }
        const supporting = [
          ...draft.supporting,
          ...read.map((each) => ({ name: each.name, text: joined([each]) })),
        ];
        const { length } = withSupporting(wholeText(draft), supporting);
        if (length > DESIGN_LIMITS.text) {
          throw new DesignRefused("wrong", tooLong("With that, it", length));
        }
        const top = marking && (!draft.marking || above(marking, draft.marking));
        await tx.query(
          `UPDATE solution_drafts SET supporting = $2::jsonb, files = $3::jsonb, unseen = $4::jsonb,
                  buried = $5::jsonb, marking = $6 WHERE id = $1`,
          [
            id,
            secretJson(supporting),
            JSON.stringify([...draft.files, ...files]),
            secretJson([...draft.unseen, ...read.flatMap((each) => each.unseen ?? [])]),
            secretJson([...draft.buried, ...read.flatMap((each) => each.buried ?? [])]),
            top ? marking : draft.marking,
          ],
        );
      }),

    /** Takes a supporting document out again, and the pictures that were in it. */
    unsupport: (who: Worker, id: string, name: string) =>
      change(who, id, async (tx, draft) => {
        if (!draft.supporting.some((each) => each.name === name)) {
          throw new DesignRefused("missing", "That document isn't here any more.");
        }
        await tx.query(
          "UPDATE solution_drafts SET supporting = $2::jsonb, files = $3::jsonb WHERE id = $1",
          [
            id,
            secretJson(draft.supporting.filter((each) => each.name !== name)),
            JSON.stringify(draft.files.filter((each) => each.name !== name)),
          ],
        );
        await tx.query(
          "DELETE FROM draft_pictures WHERE draft_id = $1 AND right(name, length($2)) = $2",
          [id, ` in ${name}`],
        );
      }),

    rename: (who: Worker, id: string, to: { name: string; teamId: string; aiSystem: boolean }) =>
      change(who, id, async (tx, draft) => {
        // The next version of a design keeps the design's own name and team.
        if (draft.design_id) return;
        if (to.teamId !== draft.team_id) {
          onlyStarter(who, draft, "move it to another team");
          // It was shared inside the old team. The new one starts with nobody on it.
          await tx.query("DELETE FROM draft_people WHERE draft_id = $1", [id]);
        }
        await tx.query(
          "UPDATE solution_drafts SET name = $2, team_id = $3, ai_system = $4 WHERE id = $1",
          [id, to.name, to.teamId, to.aiSystem],
        );
      }),

    /** Lets someone on the team open the draft and work on it, or stops them. */
    share: (who: Worker, id: string, person: string, on: boolean) =>
      change(who, id, async (tx, draft) => {
        onlyStarter(who, draft, "change who it's shared with");
        const { rows } = on
          ? await tx.query(
              `INSERT INTO draft_people (draft_id, person_id)
               SELECT $1, p.id FROM people p
                WHERE p.id = $2 AND p.id <> $3 AND ${WRITES_FOR("$4", "$5")}
               ON CONFLICT (draft_id, person_id) DO UPDATE SET person_id = EXCLUDED.person_id
               RETURNING person_id`,
              [id, person, who.id, draft.team_id, who.orgId],
            )
          : await tx.query(
              "DELETE FROM draft_people WHERE draft_id = $1 AND person_id = $2 RETURNING person_id",
              [id, person],
            );
        if (!rows.length) {
          if (!on) return;
          throw new DesignRefused("wrong", "Pick someone else on your team who works on designs.");
        }
        await audit(tx, who, on ? "draft.share" : "draft.unshare", { draft: id, person });
      }),

    /** The person's word on a section: what it says, that Desk's is right, or that it isn't known. */
    write: (
      who: Worker,
      id: string,
      section: SectionId,
      input:
        | {
            text: string;
            from?: string | undefined;
            by?: "desk" | undefined;
            checked?: false | undefined;
          }
        | { right: true }
        | { notKnown: true; note?: string | undefined }
        | { picture: true }
        | { again: true },
      /** What the section said when they started, so nobody writes over someone else's words. */
      was?: string | null,
    ) =>
      change(who, id, async (tx, draft) => {
        if (covered([asFile(draft)])[section] !== undefined) {
          throw new DesignRefused("wrong", "That section is in your document already.");
        }
        const now = draft.sections[section];
        if (was !== undefined && was !== (now?.text ?? null)) {
          throw new DesignRefused(
            "changed",
            "Someone changed this section while you had it open. Look at theirs first.",
          );
        }
        const sections = { ...draft.sections };
        if ("text" in input) {
          const same = now?.text === input.text;
          sections[section] = {
            text: input.text,
            // The words they gave, when what's saved was written or quoted from them.
            from: input.from ?? (same ? (now.from ?? null) : null),
            by: input.by ?? (same ? now.by : "person"),
            ok: input.checked ?? true,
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
          const text = input.note ? `${NOT_KNOWN} ${input.note}` : NOT_KNOWN;
          sections[section] = { text, from: null, by: "person", ok: true };
        }
        const wrote = sections[section];
        if (wrote) sections[section] = { ...wrote, who: who.id };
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
          await tx.query(
            "UPDATE solution_drafts SET cleared = cleared || $2::text[] WHERE id = $1",
            [id, about.map((each) => each.id)],
          );
          await audit(tx, who, "draft.false-alarm", at);
          await gate.record(who, "draft", about, "kept", tx);
          return;
        }
        const gone = about.map((each) => each.id);
        const { unseen, buried } = draft;
        const cut = (text: string) => withoutStops(text, gone, unseen, buried);
        const isGone = (each: string) =>
          stopsIn("", [each], buried.includes(each) ? [each] : []).some((one) =>
            gone.includes(one.id),
          );
        const sections: DraftRow["sections"] = Object.fromEntries(
          Object.entries(draft.sections).map(([key, each]) => [
            key,
            { ...each, text: cut(each.text), from: each.from && cut(each.from) },
          ]),
        );
        // What they sent is kept beside the rewrite, so it's looked at too.
        const inFiles = stopsIn(
          `${draft.body}\n\n${draft.rewrite?.original ?? ""}`,
          unseen,
          buried,
        ).some((each) => gone.includes(each.id));
        // The picture was in a file that's no longer kept.
        if (inFiles && draft.sections.diagram?.text === PICTURE) delete sections.diagram;
        if (inFiles) await tx.query("DELETE FROM draft_pictures WHERE draft_id = $1", [id]);
        await saveSections(tx, id, sections);
        await tx.query(
          `UPDATE solution_drafts SET body = $2, unseen = $3::jsonb, files = $4::jsonb,
                  buried = $5::jsonb WHERE id = $1`,
          [
            id,
            secret(cut(draft.body)),
            secretJson(unseen.filter((each) => !isGone(each))),
            JSON.stringify(
              draft.files.filter(
                (file) => !inFiles || draft.supporting.some((each) => each.name === file.name),
              ),
            ),
            secretJson(buried.filter((each) => !isGone(each))),
          ],
        );
        if (draft.rewrite) {
          await tx.query("UPDATE solution_drafts SET rewrite = $2::jsonb WHERE id = $1", [
            id,
            secretJson({
              ...draft.rewrite,
              original: cut(draft.rewrite.original),
              left: draft.rewrite.left.map((each) => ({ ...each, text: cut(each.text) })),
            }),
          ]);
        }
        if (draft.returned) {
          const less = (text: string | null) => text && cut(text);
          await tx.query("UPDATE solution_drafts SET returned = $2::jsonb WHERE id = $1", [
            id,
            secretJson({
              ...draft.returned,
              changes: draft.returned.changes.map((each) => ({ ...each, after: less(each.after) })),
            }),
          ]);
        }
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
        await gate.record(who, "draft", about, "removed", tx);
      }),

    /** Whose words a section keeps: the ones in their copy, or the latest version's. */
    choose: (who: Worker, id: string, heading: string, use: "mine" | "theirs") =>
      change(who, id, async (tx, draft) => {
        const all = draft.returned?.changes ?? [];
        const about = all.find((each) => each.heading === heading);
        if (!draft.returned || !about) {
          throw new DesignRefused("missing", "That change isn't on the list any more.");
        }
        const there = sectionText(draft.body, heading) ?? "";
        const fixed = Object.values(draft.items).some(
          (each) => each?.is === "done" && each.change && there.includes(each.change.after),
        );
        if (fixed) {
          throw new DesignRefused(
            "changed",
            "A finding's fix is in that section. Undo the fix first, then pick again.",
          );
        }
        const words = use === "mine" ? about.after : about.now;
        const returned: Returned = {
          ...draft.returned,
          changes: all.map((each) => (each === about ? { ...each, use } : each)),
        };
        await tx.query("UPDATE solution_drafts SET body = $2, returned = $3::jsonb WHERE id = $1", [
          id,
          secret(sectionSet(draft.body, heading, words)),
          secretJson(returned),
        ]);
      }),

    /** Asks Desk to write one section, or every gap, from the document and what the person says. */
    async ask(
      who: Worker,
      id: string,
      input: { section: SectionId | null; said: string | null; finding?: string | undefined },
    ): Promise<DraftView> {
      const open = await asking(who.orgId);
      if (!open.open) throw new DesignRefused("no-engine", open.says ?? NO_MODEL);
      return change(who, id, async (tx, draft) => {
        await clearToAsk(tx, who, draft);
        if (input.finding && !(await openItem(tx, who, draft, input.finding))) {
          throw new DesignRefused("missing", "No such finding.");
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          `INSERT INTO draft_turns (draft_id, org_id, section, said, finding)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [id, who.orgId, input.section, secret(input.said), input.finding ?? null],
        );
        await enqueue(tx, { orgId: who.orgId, kind: DRAFT_TURN, ref: saved[0]?.id ?? "" });
      });
    },

    /** Refused when Desk can't be asked about this draft now. */
    async canAsk(who: Worker, id: string): Promise<void> {
      const open = await asking(who.orgId);
      if (!open.open) throw new DesignRefused("no-engine", open.says ?? NO_MODEL);
      await clearToAsk(db, who, await own(db, who, id));
    },

    /** What was sent in, while it's still in its own layout. */
    words: async (who: Worker, id: string) => (await own(db, who, id)).body,

    /** Keeps a document that needed no agent to go into the template. */
    keep: (who: Worker, id: string, { texts, ...rewrite }: Rewritten) =>
      change(who, id, (tx) => keepRewrite(tx, id, texts, rewrite)),

    /** Asks Desk to write the whole document into the template. */
    async restyle(who: Worker, id: string): Promise<DraftView> {
      const open = await asking(who.orgId);
      if (!open.open) throw new DesignRefused("no-engine", open.says ?? NO_MODEL);
      return change(who, id, async (tx, draft) => {
        await clearToAsk(tx, who, draft);
        if (!draft.body || draft.rewrite || draft.returned) {
          throw new DesignRefused("wrong", "It's in the template already.");
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          "INSERT INTO draft_turns (draft_id, org_id, rewrites) VALUES ($1, $2, true) RETURNING id",
          [id, who.orgId],
        );
        await enqueue(tx, { orgId: who.orgId, kind: DRAFT_TURN, ref: saved[0]?.id ?? "" });
      });
    },

    /**
     * Fills an empty draft from a signed design. Every section is one to check, because it was right
     * for that design, not this one. Its exceptions were for that design alone, so they stay behind.
     */
    reuse: (who: Worker, id: string, from: { id: string; version: number; text: string }) =>
      change(who, id, async (tx, draft) => {
        if (draft.body || draft.design_id || Object.keys(draft.sections).length) {
          throw new DesignRefused("wrong", "There's something in this one already. Start another.");
        }
        const has = covered([{ name: "design.md", text: from.text }]);
        const sections: DraftRow["sections"] = Object.fromEntries(
          OUTLINE.flatMap(({ id: section }) => {
            const text = has[section]?.trim();
            return text && section !== "exceptions"
              ? [[section, { text, from: null, by: "desk" as const, ok: false }]]
              : [];
          }),
        );
        await saveSections(tx, id, sections);
        await tx.query(
          "UPDATE solution_drafts SET reused_id = $2, reused_version = $3 WHERE id = $1",
          [id, from.id, from.version],
        );
      }),

    /** Asks for a private check: what the reviewers are likely to raise, for this person alone. */
    async check(who: Worker, id: string): Promise<DraftView> {
      const open = await asking(who.orgId);
      if (!open.open) throw new DesignRefused("no-engine", open.says ?? NO_MODEL);
      if (!(await rules(db).inUse(who.orgId))) {
        throw new DesignRefused(
          "not-ready",
          "There are no published standards to check it against.",
        );
      }
      return change(who, id, async (tx, draft) => {
        onlyStarter(who, draft, "ask for a private check");
        await clearToAsk(tx, who, draft);
        if (!wholeText(draft, "ok")) {
          throw new DesignRefused("not-ready", "Write something first, then check it.");
        }
        const { rows: saved } = await tx.query<{ id: string }>(
          "INSERT INTO draft_turns (draft_id, org_id, checks) VALUES ($1, $2, true) RETURNING id",
          [id, who.orgId],
        );
        await enqueue(tx, { orgId: who.orgId, kind: DRAFT_TURN, ref: saved[0]?.id ?? "" });
      });
    },

    /** The words that were sent, for one section or one part that was left out. */
    async original(who: Worker, id: string, of: { section: SectionId } | { left: number }) {
      const { rewrite } = await own(db, who, id);
      if (!rewrite) throw missing();
      const at =
        "section" in of
          ? rewrite.sections[of.section]?.pieces
          : rewrite.left.find((each) => each.at === of.left)?.pieces;
      const all = pieces(rewrite.original);
      return (at ?? []).flatMap((each) => {
        const piece = all[each];
        return piece ? [{ under: piece.under.at(-1) ?? null, text: piece.text }] : [];
      });
    },

    /** Puts a part that was left out into a section, in the person's own words. */
    putBack: (who: Worker, id: string, at: number, section: SectionId) =>
      change(who, id, async (tx, draft) => {
        const part = draft.rewrite?.left.find((each) => each.at === at);
        if (!draft.rewrite || !part) {
          throw new DesignRefused("missing", "That part isn't on the list any more.");
        }
        const now = draft.sections[section];
        const known = now && now.text.trim() !== NOT_KNOWN;
        await saveSections(tx, id, {
          ...draft.sections,
          [section]: {
            text: [known ? now.text : "", part.text].filter(Boolean).join("\n\n"),
            from: null,
            by: known ? now.by : "person",
            ok: true,
          },
        });
        const was = draft.rewrite.sections[section];
        const rewrite: Rewrite = {
          ...draft.rewrite,
          left: draft.rewrite.left.filter((each) => each !== part),
          sections: {
            ...draft.rewrite.sections,
            [section]: {
              pieces: [...(was?.pieces ?? []), ...part.pieces].sort((a, b) => a - b),
              reworded: was?.reworded ?? false,
            },
          },
        };
        await tx.query("UPDATE solution_drafts SET rewrite = $2::jsonb WHERE id = $1", [
          id,
          secretJson(rewrite),
        ]);
      }),

    /**
     * What the person does about a finding: puts Desk's change in, or their own, takes it back out,
     * or says it can wait or isn't known yet.
     */
    settleItem: (
      who: Worker,
      id: string,
      finding: string,
      input:
        | { accept: string | null }
        | { undo: true }
        | { todo: true }
        | { notKnown: string | null }
        | { reopen: true },
    ) =>
      change(who, id, async (tx, draft) => {
        if (!(await openItem(tx, who, draft, finding))) {
          throw new DesignRefused("missing", "No such finding.");
        }
        const now = draft.items[finding];
        let body = fixedIn(draft);
        let next: ItemState | undefined;
        if (now?.is === "done" && !("undo" in input)) {
          throw new DesignRefused(
            "decided",
            "That one is in your document already. Undo it first.",
          );
        }
        if ("accept" in input) {
          const about = await resolving(tx).finding(who.orgId, draft.design_id ?? "", finding);
          // In their own words, it takes the place of what the finding quotes.
          const quote =
            about?.finding.evidence.kind === "quoted" ? about.finding.evidence.quote : null;
          const own = now?.change ?? {
            before: quote && isThereOnce(body, quote) ? quote : null,
            after: "",
            under: about?.under ?? null,
          };
          const made = { ...own, after: input.accept ?? own.after };
          if (!made.after) throw new DesignRefused("wrong", "Write what changes first.");
          // A draft that began as a file keeps its words in one place, so the change goes there.
          const with_ = changedAll(body, made);
          if (with_ === null) {
            throw new DesignRefused(
              "changed",
              "The words this changes aren't in your document any more. Ask Desk again.",
            );
          }
          body = with_;
          next = { is: "done", change: made };
        } else if ("undo" in input) {
          const was = now?.change;
          if (now?.is !== "done" || !was) return;
          const without = changedBack(body, was);
          if (without === null) {
            throw new DesignRefused(
              "changed",
              "Those words have changed since, so change them there.",
            );
          }
          body = without;
          next = { is: "suggested", change: was };
        } else if ("todo" in input) next = { ...now, is: "todo" };
        else if ("notKnown" in input) {
          next = { ...now, is: "unknown", note: input.notKnown ?? undefined };
        }
        const others = Object.entries(draft.items).filter(([id]) => id !== finding);
        const items = Object.fromEntries(next ? [...others, [finding, next]] : others);
        // One written into the template keeps its words by section, so they go back there.
        if (!draft.body) {
          const has = covered([{ name: "design.md", text: body }]);
          const sections = { ...draft.sections };
          for (const { id: section } of OUTLINE) {
            const text = has[section]?.trim();
            const was = draft.sections[section];
            if (!text || (was && (!was.ok || was.text.trim() === text))) continue;
            sections[section] = { text, from: null, by: "person", ok: true };
          }
          await saveSections(tx, id, sections);
        }
        await tx.query("UPDATE solution_drafts SET body = $2, items = $3::jsonb WHERE id = $1", [
          id,
          secret(draft.body && body),
          secretJson(items),
        ]);
      }),

    /** Asks someone on the team who knows. It waits on them until they answer. */
    pass: (who: Worker, id: string, finding: string, to: string, question: string) =>
      change(who, id, async (tx, draft) => {
        const item = await openItem(tx, who, draft, finding);
        if (!item) throw new DesignRefused("missing", "No such finding.");
        const { rows } = await tx.query(
          "SELECT 1 FROM project_team_members WHERE team_id = $1 AND person_id = $2",
          [draft.team_id, to],
        );
        if (!rows.length || to === who.id) {
          throw new DesignRefused("wrong", "Pick someone else on your team.");
        }
        await tx.query(
          `INSERT INTO draft_asks (draft_id, org_id, finding, title, to_id, question, by_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (draft_id, finding) DO UPDATE
             SET to_id = EXCLUDED.to_id, by_id = EXCLUDED.by_id, question = EXCLUDED.question, asked_at = now(),
                 answer = NULL, answered_at = NULL`,
          [id, who.orgId, finding, secret(item.title), to, secret(question), who.id],
        );
        await tx.query("UPDATE solution_drafts SET items = $2::jsonb WHERE id = $1", [
          id,
          secretJson({ ...draft.items, [finding]: { ...draft.items[finding], is: "passed" } }),
        ]);
      }),

    /** What others on the team are waiting to hear from this person. */
    async asks(who: Worker): Promise<Asked[]> {
      const { rows } = await db.query<{
        id: string;
        title: string;
        question: string;
        by: string;
        design: string;
        asked_at: Date;
      }>(
        `SELECT a.id, a.title, a.question, p.name AS by, d.name AS design, a.asked_at
           FROM draft_asks a
           JOIN solution_drafts d ON d.id = a.draft_id
           JOIN people p ON p.id = COALESCE(a.by_id, d.person_id)
          WHERE a.org_id = $1 AND a.to_id = $2 AND a.answered_at IS NULL
            AND d.team_id = ANY($3::text[])
          ORDER BY a.asked_at`,
        [who.orgId, who.id, who.teams.map((team) => team.id)],
      );
      return rows.map(({ asked_at, ...each }) => ({
        ...each,
        at: new Date(asked_at).toISOString(),
      }));
    },

    async answer(who: Worker, id: string, words: string): Promise<void> {
      const { rows } = isId(id)
        ? await db.query(
            `UPDATE draft_asks SET answer = $4, answered_at = now()
              WHERE id = $1 AND org_id = $2 AND to_id = $3 AND answered_at IS NULL RETURNING id`,
            [id, who.orgId, who.id, secret(words)],
          )
        : { rows: [] };
      if (!rows.length) throw new DesignRefused("missing", "That question isn't waiting any more.");
    },

    /** The document as it stands, to download. */
    async document(who: Worker, id: string): Promise<{ name: string; text: string }> {
      const draft = await own(db, who, id);
      const text = finished(
        ...([draft, who, wholeText(draft), await nextVersion(draft)] as const),
        "Draft, not sent for review",
      );
      return { name: draft.name || "Solution design", text: `${text.trim()}\n` };
    },

    /** What goes for review, once every section is right. */
    async submission(
      who: Worker,
      id: string,
      /** When the draft they read was last changed. */
      read?: string,
    ): Promise<{
      draft: DraftRow;
      text: string;
      template: string | null;
      steering: Steering[];
    }> {
      const draft = await own(db, who, id);
      onlyStarter(who, draft, "submit it");
      const now = await view(who, id);
      // They say it's correct, so it has to be what they read.
      if (read && now.sharing.with.length && read !== now.updatedAt) {
        throw new DesignRefused(
          "changed",
          "Someone changed this draft while you were reading it. Look at it again, then submit it.",
        );
      }
      if (!now.ready) {
        throw new DesignRefused("not-ready", "Check every section first. Some still need you.");
      }
      const next = await nextVersion(draft);
      if (draft.returned && draft.returned.latest !== next - 1) {
        throw new DesignRefused(
          "changed",
          `Version ${String(next - 1)} went in while you were on this. Upload your copy again and the desk will line the two up.`,
        );
      }
      const items = await resolve.list(who, draft);
      const words = [wholeText(draft, "ok"), toConfirm(items)].filter(Boolean).join("\n\n");
      const text = withSupporting(finished(draft, who, words, next), draft.supporting);
      const marked = await gate.whyMarked(who.orgId, draft.marking);
      if (marked) throw new DesignRefused("wrong", marked);
      // Once more on exactly what goes, notes and all.
      const left = stopsIn(text, draft.unseen, draft.buried).find(
        (each) => !draft.cleared.includes(each.id),
      );
      if (left) {
        throw new DesignRefused(
          "not-ready",
          `${left.says} (${left.shown}) is still in there. Take it out first.`,
        );
      }
      return {
        draft,
        text,
        template: templateIn(text),
        steering: steering(text, draft.unseen, draft.buried),
      };
    },

    /** Says what was fixed, on the version it was found in, so the next review looks for it. */
    async claimFixes(who: Worker, draft: DraftRow): Promise<void> {
      const review = draft.design_id && (await resolve.reviewFor(who.orgId, draft.design_id));
      if (!review) return;
      for (const each of await resolve.list(who, draft)) {
        if (each.is !== "done" || !each.change) continue;
        await feedback(db).claimFixed(
          who.orgId,
          { reviewId: review.id, findingId: each.id },
          { note: `The design now says: ${each.change.after}`.slice(0, 1000), byId: who.id },
        );
      }
    },

    /** Gone once it's sent, or when the person throws it away. */
    async remove(who: Worker, id: string): Promise<void> {
      const draft = await own(db, who, id);
      onlyStarter(who, draft, "delete it");
      await db.query("DELETE FROM solution_drafts WHERE id = $1", [draft.id]);
    },
  };
}
