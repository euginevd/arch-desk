import {
  AGENT_LEAVES,
  batches,
  dropped,
  type Dropped,
  carriedOver,
  keptAs,
  type LeftOut,
  madeUp,
  OUTLINE,
  type Piece,
  type Placed,
  placedByCode,
  pieces,
  SECTION_IDS,
  type SectionId,
  templateById,
} from "@arch-desk/checks";
import { type Agent, type AgentRun, runAgent } from "@arch-desk/engine";
import type { LanguageModel } from "@arch-desk/engine";
import { z } from "zod";
import type { StepStore } from "@arch-desk/engine";

// Writes someone's own document into the solution design template. Code cuts it into pieces, one agent
// says where each goes, and another writes each section from its own pieces, a part at a time, so the
// length of the document doesn't matter. Code checks both: every piece is in a section or on the list
// of what was left out, and no number or name is new. The person reads it and says it's correct
// before it goes anywhere.

/** How much an agent reads at once, in characters. */
export const PART = { sort: 30_000, write: 45_000 } as const;
/** How many runs go side by side. */
const AT_ONCE = 3;

/** What the title table can say, by the template's own names for it. */
export const DETAILS = {
  businessOwner: "Business owner",
  technicalOwner: "Technical owner",
  goLive: "Planned go-live",
} as const;
type Detail = keyof typeof DETAILS;

/** What the draft keeps about how it was rewritten. */
export interface Rewrite {
  /** The document as it was sent, less anything private that was taken out. */
  original: string;
  sections: Partial<Record<SectionId, { pieces: number[]; reworded: boolean }>>;
  left: Dropped[];
  details: Partial<Record<Detail, string>>;
}
export interface Rewritten extends Rewrite {
  texts: Partial<Record<SectionId, string>>;
}

const Why = z.enum(AGENT_LEAVES);
const Found = z.strictObject({ value: z.string().trim().min(1).max(200), piece: z.int() });

/** Where each piece goes. An answer that misses one, or counts one twice, is turned down. */
export const sortedSchema = (given: readonly Piece[]) =>
  z
    .strictObject({
      places: z.array(
        z.strictObject({
          first: z.int(),
          last: z.int(),
          to: z.array(z.enum(SECTION_IDS as [SectionId, ...SectionId[]])).max(3),
          why: Why.nullable(),
        }),
      ),
      details: z.strictObject({
        businessOwner: Found.nullable(),
        technicalOwner: Found.nullable(),
        goLive: Found.nullable(),
      }),
    })
    .superRefine(({ places, details }, c) => {
      const say = (path: (string | number)[], message: string) => {
        c.addIssue({ code: "custom", path, message });
      };
      const counted = new Map<number, number>();
      const known = new Set(given.map((piece) => piece.at));
      places.forEach((each, i) => {
        if ((each.why === null) === (each.to.length === 0)) {
          say(["places", i], "Give a section, or a reason. Not both");
        }
        for (const piece of given) {
          if (piece.at >= each.first && piece.at <= each.last) {
            counted.set(piece.at, (counted.get(piece.at) ?? 0) + 1);
          }
        }
        if (!known.has(each.first) || !known.has(each.last)) {
          say(["places", i], "There's no piece with that number");
        }
      });
      const wrong = given.filter((piece) => counted.get(piece.at) !== 1).map((piece) => piece.at);
      if (wrong.length) {
        say(["places"], `Put each of these in one entry: ${wrong.slice(0, 40).join(", ")}`);
      }
      for (const [name, each] of Object.entries(details)) {
        const from = each && given.find((piece) => piece.at === each.piece);
        if (each && !from?.text.includes(each.value)) {
          say(["details", name], "Copy it exactly from the piece you name");
        }
      }
    });

/** One section. A number or a name its pieces never had is turned down. */
export const sectionSchema = (given: { pieces: readonly Piece[]; from: string }) =>
  z
    .strictObject({
      text: z.string().trim().max(60_000),
      left: z.array(z.strictObject({ piece: z.int(), why: Why })),
    })
    .superRefine(({ text, left }, c) => {
      const say = (path: string, message: string) => {
        c.addIssue({ code: "custom", path: [path], message });
      };
      const made = madeUp(text, given.from);
      if (made.length) {
        say("text", `Nobody wrote ${made.slice(0, 10).join(" or ")}. Leave it out`);
      }
      if (/^\s{0,3}(?:#{1,2}\s|=+\s*$)/m.test(text))
        say("text", "Use only ### headings or smaller");
      if (left.some((each) => !given.pieces.some((piece) => piece.at === each.piece))) {
        say("left", "There's no piece with that number");
      }
      if (!text && left.length < given.pieces.length) {
        say("text", "Write the section, or say why every piece is left out");
      }
    });

const asBlock = (piece: Piece) => ({
  piece: piece.at,
  under: piece.under.join(" > ") || null,
  text: piece.text,
});
const joinedText = (all: readonly Piece[]) =>
  all.map((piece) => [...piece.under, piece.text].join("\n")).join("\n\n");

const plain = (text: string) => text.replace(/\s+/g, " ").trim();

/** Joins what's known about every piece into the document and its list of changes. */
function together(
  original: string,
  all: readonly Piece[],
  placed: ReadonlyMap<number, Placed>,
  written: ReadonlyMap<SectionId, { text: string; reworded: boolean }>,
  leftBy: ReadonlyMap<number, LeftOut>,
  details: Rewrite["details"],
): Rewritten {
  const texts: Rewritten["texts"] = {};
  const sections: Rewrite["sections"] = {};
  const why = new Map<number, LeftOut>();
  for (const { id } of OUTLINE) {
    const now = written.get(id);
    if (!now?.text.trim()) continue;
    texts[id] = now.text;
    const own = all.filter((piece) => {
      const at = placed.get(piece.at);
      return at && "to" in at && at.to.includes(id);
    });
    sections[id] = { pieces: own.map((piece) => piece.at), reworded: now.reworded };
  }
  for (const piece of all) {
    const at = placed.get(piece.at);
    if (!at) why.set(piece.at, "unplaced");
    else if ("why" in at) why.set(piece.at, at.why);
    // Whatever the agent says, a piece counts as in only when its own words are there.
    else if (!at.to.some((id) => !sections[id]?.reworded && texts[id])) {
      const there = at.to.some((id) => carriedOver(piece.text, texts[id] ?? ""));
      if (!there) why.set(piece.at, leftBy.get(piece.at) ?? "shortened");
    }
  }
  return { original, texts, sections, left: dropped(all, why), details };
}

/**
 * The document in the template with no agent at all, when it follows the template already. Its words
 * stay exactly as they are. Null when it needs an agent.
 */
export function rewrittenByCode(original: string): Rewritten | null {
  const all = pieces(original);
  const placed = new Map<number, Placed>();
  for (const piece of all) {
    // The title table is made again.
    const at = piece.under.length < 2 && isTitleTable(piece) ? null : placedByCode(piece);
    if (at) placed.set(piece.at, at);
    else if (!isTitleTable(piece)) return null;
  }
  const rest = all.filter((piece) => placed.has(piece.at));
  const written = new Map<SectionId, { text: string; reworded: boolean }>();
  for (const id of SECTION_IDS) {
    const own = rest.filter((piece) => {
      const at = placed.get(piece.at);
      return at && "to" in at && at.to.includes(id);
    });
    if (!own.length) continue;
    const text = keptAs(id, own);
    if (text === null) return null;
    written.set(id, { text, reworded: false });
  }
  if (!written.size) return null;
  return together(original, rest, placed, written, new Map(), titleDetails(all));
}

const ROW = /^\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*$/;
const LABELS = ["Version", "Status", ...(templateById("solution-design")?.details ?? [])];
/** The table under the title, which has the template's own names down its side. */
const isTitleTable = (piece: Piece) =>
  piece.text
    .split("\n")
    .slice(2)
    .some((line) => LABELS.includes(ROW.exec(line)?.[1] ?? ""));
function titleDetails(all: readonly Piece[]): Rewrite["details"] {
  const rows = all
    .filter(isTitleTable)
    .flatMap((piece) => piece.text.split("\n"))
    .map((line) => ROW.exec(line));
  return Object.fromEntries(
    Object.entries(DETAILS).flatMap(([key, label]) => {
      const value = rows.find((row) => row?.[1] === label)?.[2];
      return value ? [[key, value]] : [];
    }),
  );
}

/** The design writer's jobs that this needs. */
export type RewriteJob = "sort-a-document" | "rewrite-a-section";
export interface RewriteOptions {
  agent: (job: RewriteJob) => Agent;
  model: (agent: Agent) => LanguageModel;
  store: StepStore;
  signal: AbortSignal;
  onProgress: (done: number, of: number) => Promise<void>;
}
export type RewriteOutcome =
  | { ok: true; rewritten: Rewritten; by: string; model: string; tokens: number }
  | { ok: false; problem: string; tokens: number };

class GaveUp extends Error {}

/** Writes the document into the template. It carries on from its saved steps after a restart. */
export async function rewriteDesign(
  original: string,
  opts: RewriteOptions,
): Promise<RewriteOutcome> {
  const saved = await opts.store.load();
  const all = pieces(original);
  const placed = new Map<number, Placed>();
  const leftBy = new Map<number, LeftOut>();
  const details: Rewrite["details"] = titleDetails(all);
  for (const piece of all) {
    const at = isTitleTable(piece) ? { why: "front-matter" as const } : placedByCode(piece);
    if (at) placed.set(piece.at, at);
  }
  const sorting = batches(
    all.filter((piece) => !placed.has(piece.at)),
    PART.sort,
  );
  let tokens = 0;
  let model = "";
  let done = 0;
  // A guess until the pieces are sorted, so the count never goes backwards.
  let of = sorting.length + SECTION_IDS.length;
  await opts.onProgress(done, of);

  /** One run of an agent, or what it answered before a restart. A run that fails is tried once more. */
  async function step<T>(
    name: string,
    job: RewriteJob,
    input: Record<string, unknown>,
    output: z.ZodType<T>,
  ): Promise<T> {
    const before = output.safeParse(saved[name]);
    if (before.success) return before.data;
    const agent = opts.agent(job);
    for (let tries = 1; ; tries++) {
      const run: AgentRun<T> = await runAgent({
        ...{ agent, input, output, signal: opts.signal },
        model: opts.model(agent),
      });
      opts.signal.throwIfAborted();
      tokens += run.tokens.total;
      model = run.model;
      if (run.ok) {
        await opts.store.save(name, run.answer as never, tries);
        return run.answer;
      }
      if (tries === 2) throw new GaveUp(run.problem);
    }
  }
  const finished = async () => {
    done += 1;
    await opts.onProgress(done, of);
  };

  try {
    await inTurns(sorting, async (batch, i) => {
      const { places, details: found } = await step(
        `sort-${String(i)}`,
        "sort-a-document",
        {
          sections: OUTLINE.map(({ id, heading, guide }) => ({ id, heading, guide })),
          pieces: batch.map(asBlock),
        },
        sortedSchema(batch),
      );
      for (const each of places) {
        for (const piece of batch) {
          if (piece.at < each.first || piece.at > each.last) continue;
          placed.set(piece.at, each.why === null ? { to: each.to } : { why: each.why });
        }
      }
      for (const [key, each] of Object.entries(found)) {
        if (each) details[key as Detail] ??= each.value;
      }
      await finished();
    });

    const written = new Map<SectionId, { text: string; reworded: boolean }>();
    const parts = OUTLINE.flatMap((section) => {
      const own = all.filter((piece) => {
        const at = placed.get(piece.at);
        return at && "to" in at && at.to.includes(section.id);
      });
      if (!own.length) return [];
      const kept = keptAs(section.id, own);
      if (kept !== null) {
        written.set(section.id, { text: kept, reworded: false });
        return [];
      }
      const words = own.filter((piece) => !piece.diagram);
      return [{ section, own, batches: batches(words, PART.write) }];
    });
    of = sorting.length + parts.reduce((sum, each) => sum + each.batches.length, 0);
    const shape = (heading: string) =>
      templateById("solution-design")?.sections.find((each) => each.heading === heading)?.body;
    await inTurns(parts, async ({ section, own, batches: turns }) => {
      let text = "";
      for (const [i, batch] of turns.entries()) {
        const answer = await step(
          `${section.id}-${String(i)}`,
          "rewrite-a-section",
          {
            section: {
              heading: section.heading,
              guide: section.guide,
              shape: shape(section.heading) ?? "Sentences.",
            },
            pieces: batch.map(asBlock),
            sofar: text || "Nothing yet.",
          },
          sectionSchema({ pieces: batch, from: `${text}\n${joinedText(batch)}` }),
        );
        text = answer.text;
        for (const each of answer.left) leftBy.set(each.piece, each.why);
        await finished();
      }
      // Diagrams go in as they came.
      const words = own.filter((piece) => !piece.diagram);
      const drawn = own.filter((piece) => piece.diagram).map((piece) => piece.text);
      written.set(section.id, {
        text: [...drawn, text].filter(Boolean).join("\n\n"),
        reworded: plain(text) !== plain(words.map((piece) => piece.text).join("\n")),
      });
    });
    return {
      ok: true,
      rewritten: together(original, all, placed, written, leftBy, details),
      by: opts.agent("rewrite-a-section").ref,
      ...{ model, tokens },
    };
  } catch (error) {
    if (error instanceof GaveUp) return { ok: false, problem: error.message, tokens };
    throw error;
  }
}

/** Runs the work a few at a time, and stops at the first that throws. */
async function inTurns<T>(all: readonly T[], work: (each: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, all.length) }, async () => {
      while (next < all.length) {
        const i = next++;
        await work(all[i] as T, i);
      }
    }),
  );
}
