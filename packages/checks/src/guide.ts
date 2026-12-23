// A guide is a template's note on what to write under a heading. In Markdown it's a comment. Word has
// no such thing, so there it's a line in square brackets, and reading the file turns it back.

export const FILL_IN = "[name]";

const COMMENT = /^<!--\s*Guide:\s*(.*?)\s*-->$/;
const BRACKETS = /^\[Guide: ([^\]]*)\]$/;

/** A guide's words, when that's all the line is. */
export const guideIn = (line: string): string | null => COMMENT.exec(line.trim())?.[1] ?? null;

export const guideForWord = (words: string) => `[Guide: ${words.replaceAll("]", ")")}]`;

/** A line from a Word file, with a guide nobody replaced back as a comment. */
export const guideFromWord = (line: string): string => {
  const words = BRACKETS.exec(line)?.[1];
  return words === undefined ? line : `<!-- Guide: ${words} -->`;
};
