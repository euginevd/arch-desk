import { createHash } from "node:crypto";
import {
  cut,
  SECRETS,
  sensitiveAt,
  type Sensitive,
  type SensitiveKind,
  withoutSensitive,
} from "./sensitive.ts";
import { aimed } from "./steering.ts";

// The first gate. Everything someone types or uploads goes through here before a model can read it:
// passwords and keys, people's details, and words aimed at the AI. A file goes through file-safety.ts
// first, and markings.ts says whether it may go at all. No model is called, so nothing leaves to be
// checked, and the same words always get the same answer.

/** Goes up when what the gate looks for changes, so a score says which gate it's for. */
export const GATE_VERSION = "1.1.0";

export type StopGroup = "secret" | "personal" | "injection";
export interface Stop extends Omit<Sensitive, "kind" | "line"> {
  kind: SensitiveKind | "instruction";
  group: StopGroup;
  /** The line it's on, or null when it doesn't show in the text. */
  line: number | null;
  /** A person reading the document wouldn't see it. */
  hidden: boolean;
}
type Placed = Stop & { from: number | null; to: number | null };

const SHOWN = 160;

function stops(text: string, unseen: readonly string[], buried: readonly string[]): Placed[] {
  const all: Placed[] = [];
  const private_ = (words: string, hidden: boolean) =>
    sensitiveAt(words).map((each): Placed => ({
      ...each,
      ...(hidden && { line: null, from: null, to: null }),
      group: SECRETS.includes(each.kind) ? "secret" : "personal",
      hidden,
    }));
  all.push(...private_(text, false));
  for (const each of aimed(text, unseen, buried)) {
    const { quote, hidden, from, to } = each;
    // A quote never shows a password that's in the same sentence.
    const safe = withoutSensitive(
      quote,
      sensitiveAt(quote).map((one) => one.id),
    );
    all.push({
      id: createHash("sha256")
        .update(`instruction:${quote.toLowerCase()}`)
        .digest("hex")
        .slice(0, 16),
      kind: "instruction",
      group: "injection",
      says: hidden ? "Hidden words the AI would read" : "Words that look meant for the AI",
      shown: safe.length > SHOWN ? `${safe.slice(0, SHOWN)}…` : safe,
      line: from === null ? null : text.slice(0, from).split("\n").length,
      hidden,
      from,
      to,
    });
  }
  const known = new Set(all.map((each) => each.id));
  all.push(...unseen.flatMap((each) => private_(each, true)).filter((each) => !known.has(each.id)));
  return all.sort((a, b) => (a.from ?? Infinity) - (b.from ?? Infinity) || 0);
}

/**
 * What has to be sorted out before this goes to a model, each one once. `unseen` is text a file
 * holds that doesn't show on its page, and `buried` is any of it with no honest reason to be hidden.
 */
export function gate(
  text: string,
  unseen: readonly string[] = [],
  buried: readonly string[] = [],
): Stop[] {
  const once = new Map<string, Stop>();
  for (const { id, kind, group, says, shown, line, hidden } of stops(text, unseen, buried)) {
    if (!once.has(id)) once.set(id, { id, kind, group, says, shown, line, hidden });
  }
  return [...once.values()];
}

/** The text without these, everywhere they are. */
export function withoutStops(
  text: string,
  ids: readonly string[],
  unseen: readonly string[] = [],
  buried: readonly string[] = [],
): string {
  const places: { from: number; to: number }[] = [];
  for (const { id, from, to } of stops(text, unseen, buried)) {
    if (from === null || to === null || !ids.includes(id)) continue;
    const last = places.at(-1);
    // A password inside an instruction goes with it.
    if (last && from < last.to) last.to = Math.max(last.to, to);
    else places.push({ from, to });
  }
  return cut(text, places);
}

/** Why typed words can't go to the AI as they are, for the person who typed them, or null. */
export function whyNot(stop: Stop | undefined): string | null {
  if (!stop) return null;
  return stop.group === "injection"
    ? `This looks like an instruction to the AI, not something for it to read: “${stop.shown}”. Say it another way and send it again.`
    : `${stop.says} (${stop.shown}) is in there. Take it out and send it again.`;
}
