// A template's notes to whoever fills it in: what to write under a heading, an example of it, and a
// space for a picture or for words. In Markdown each is a comment. Word has no such thing, so there it's a shaded
// line, and reading the file finds it again by its words.

export const FILL_IN = "[name]";

const COMMENT = /^<!--\s*Guide:\s*(.*?)\s*-->$/;
const NOTE = /^<!--\s*(Guide|Example|Place|Write):\s*(.*?)\s*-->$/;
/** How the first Word templates wrote a guide. People still have those files. */
const BRACKETS = /^\[Guide: ([^\]]*)\]$/;

export type NoteKind = "Guide" | "Example" | "Place" | "Write";
export interface Note {
  kind: NoteKind;
  words: string;
}

/** A guide's words, when that's all the line is. */
export const guideIn = (line: string): string | null => COMMENT.exec(line.trim())?.[1] ?? null;

/** Any of them, when that's all the line is. */
export function noteIn(line: string): Note | null {
  const [, kind, words] = NOTE.exec(line.trim()) ?? [];
  return kind && words !== undefined ? { kind: kind as NoteKind, words } : null;
}

export const asComment = ({ kind, words }: { kind: NoteKind | "Template"; words: string }) =>
  `<!-- ${kind}: ${words} -->`;

/** What each kind starts with in a Word file. */
const LABELS: Record<NoteKind, string> = {
  Guide: "Guide",
  Example: "For example",
  Place: "",
  Write: "",
};
export const labelOf = (kind: NoteKind) => LABELS[kind];
/** A note as it reads in a Word file. */
export const noteForWord = ({ kind, words }: Note) =>
  LABELS[kind] ? `${LABELS[kind]}: ${words}` : words;

/** A line from one of the first Word templates, with a guide nobody replaced back as a comment. */
export const guideFromWord = (line: string): string => {
  const words = BRACKETS.exec(line)?.[1];
  return words === undefined ? line : asComment({ kind: "Guide", words });
};
