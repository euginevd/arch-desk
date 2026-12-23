import { randomBytes } from "node:crypto";
import type { Condition } from "@arch-desk/schemas";
import { z } from "zod";

// What an answer from the assistant looks like, and the checks code makes on it before anyone sees
// it: every source is one a tool handed back in this run, and every action is one this person
// could take on something the assistant opened for them.

/** Where a fact came from, as the panel lists it. Code writes both parts, never the model. */
export interface Source {
  label: string;
  /** The page it's on, such as #/designs/D-1001. */
  href: string;
}

/** A card for the person to confirm. Its facts are the record's own. Only `words` is the model's. */
export type DeskAction =
  | {
      kind: "sign";
      decision: string;
      design: { id: string; name: string };
      result: "approve" | "approve-with-conditions";
      conditions: Condition[];
      /** The draft as it was when the card was made. A newer one is refused by the route. */
      revision: number;
      words: string;
    }
  | {
      kind: "send-back";
      decision: string;
      design: { id: string; name: string };
      revision: number;
      words: string;
    }
  | {
      kind: "ask-fix";
      exception: string;
      finding: string;
      design: { id: string; name: string };
      team: string;
      words: string;
    };
export type ActionKind = DeskAction["kind"];
type Blank<A> = A extends unknown ? Omit<A, "words"> : never;
/** An action with everything but its words. */
export type Ready = Blank<DeskAction>;

/** What the person sees. */
export interface DeskAnswer {
  headline: string;
  /** `source` counts from 1, into `sources`. */
  points: { text: string; source: number }[];
  sources: Source[];
  next: string | null;
  action: DeskAction | null;
}

/** An answer with nothing behind it. Its words are code's, so a guess never gets through. */
export const DONT_KNOW: DeskAnswer = {
  headline: "I don't know. I couldn't find that in anything you can open.",
  points: [],
  sources: [],
  next: null,
  action: null,
};

/** Everything the tools handed back in one run, for one person. */
export class Seen {
  readonly #sources = new Map<string, Source>();
  readonly #actions = new Map<string, Ready>();
  /** New for each run, so a source named in a design, or from an earlier answer, never fits. */
  readonly #mark = randomBytes(2).toString("hex");

  /** Keeps a source and gives the id the model cites it by. */
  source(label: string, href: string): string {
    const short = label.length > 160 ? `${label.slice(0, 159)}…` : label;
    for (const [id, each] of this.#sources) {
      if (each.label === short && each.href === href) return id;
    }
    const id = `s${String(this.#sources.size + 1)}-${this.#mark}`;
    this.#sources.set(id, { label: short, href });
    return id;
  }

  /** Keeps an action this person could take, and gives its name for canPrepare. */
  action(ready: Ready): ActionKind {
    this.#actions.set(`${ready.kind} ${targetOf(ready)}`, ready);
    return ready.kind;
  }

  find = (source: string) => this.#sources.get(source);
  ready = (kind: ActionKind, target: string) => this.#actions.get(`${kind} ${target}`);
}

const targetOf = (ready: Ready) => (ready.kind === "ask-fix" ? ready.exception : ready.decision);

const words = (max: number) => z.string().trim().min(1).max(max);

/** The shape the model hands over, held to what its tools gave it. A wrong one goes back to it. */
export const answerSchema = (seen: Seen) =>
  z
    .strictObject({
      found: z
        .boolean()
        .describe("False when the tools don't have what was asked, or this person can't open it"),
      headline: words(240),
      points: z
        .array(
          z.strictObject({
            text: words(500),
            source: words(40).describe("The source a tool gave with this fact, such as s3-9f2c"),
          }),
        )
        .max(6),
      next: z.string().trim().max(200).describe("One likely next question, or empty"),
      action: z
        .strictObject({
          kind: z.enum(["sign", "send-back", "ask-fix"]),
          id: words(60).describe("The decision's id, or the exception's for ask-fix"),
          words: words(1000),
        })
        .nullable()
        .describe("Only when the person's own question asks for it. Otherwise null"),
    })
    .superRefine((answer, c) => {
      answer.points.forEach((point, i) => {
        if (!seen.find(point.source)) {
          c.addIssue({
            code: "custom",
            path: ["points", i, "source"],
            message: "No tool handed you this source. Use one you were given, or drop the point.",
          });
        }
      });
      const { action } = answer;
      if (action && !seen.ready(action.kind, action.id)) {
        c.addIssue({
          code: "custom",
          path: ["action"],
          message: "That isn't in canPrepare on anything you opened, so leave action null.",
        });
      }
    });
export type GivenAnswer = z.infer<ReturnType<typeof answerSchema>>;

/** The answer as the person sees it: its sources numbered, and its card built from the record. */
export function composeAnswer(given: GivenAnswer, seen: Seen): DeskAnswer {
  // Where it looked isn't an answer, so points about that are dropped too.
  if (!given.found) return DONT_KNOW;
  const sources: Source[] = [];
  // The schema has checked each source. Looking again here means nothing shows without one.
  const points = given.points.flatMap(({ text, source }) => {
    const from = seen.find(source);
    if (!from) return [];
    if (!sources.includes(from)) sources.push(from);
    return [{ text, source: sources.indexOf(from) + 1 }];
  });
  if (!points.length) return DONT_KNOW;
  const ready = given.action && seen.ready(given.action.kind, given.action.id);
  return {
    headline: given.headline,
    points,
    sources,
    next: given.next || null,
    action: ready && given.action ? { ...ready, words: given.action.words } : null,
  };
}
