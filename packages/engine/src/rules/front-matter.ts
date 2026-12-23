// The top part of a file from an organisation's repo: "name: value" lines between two of ---.
// Rules and systems both start with one. The text is data. Nothing in it is run or followed.

/** A value from a file, short enough to show in a message. */
export const show = (value: string) =>
  `"${value.length > 60 ? `${value.slice(0, 60)}...` : value}"`;

/** A front matter value without its comment or its quotes. As in YAML, a comment needs a space before it. */
function plain(raw: string): string {
  const quoted = /^\s*(["'])(.*?)\1\s*(?:#.*)?$/.exec(raw);
  return (quoted?.[2] ?? raw.replace(/(^|\s)#.*$/, "")).trim();
}

export interface TopPart {
  top: Map<string, string>;
  /** The lines under it. */
  rest: string[];
}

/** Reads the top part. Null when there isn't one. `say` gets each problem as a plain sentence. */
export function readTop(source: string, say: (problem: string) => void): TopPart | null {
  // The database can't store a null character, and the other one means the bytes weren't UTF-8.
  if (/[\0\uFFFD]/.test(source)) {
    say("This isn't plain UTF-8 text.");
    return null;
  }

  const lines = source
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .map((line) => line.trimEnd());
  const end = lines.indexOf("---", 1);
  if (lines[0] !== "---" || end === -1) {
    say("The top part is missing. Start the file with it, between two lines of ---.");
    return null;
  }

  const top = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const pair = /^([A-Za-z][\w-]*):(?:\s(.*))?$/.exec(line);
    if (!pair?.[1]) {
      say(`The top part has a line that isn't "name: value": ${show(line)}.`);
      continue;
    }
    if (top.has(pair[1])) say(`The top part gives ${pair[1]} twice.`);
    top.set(pair[1], plain(pair[2] ?? ""));
  }
  return { top, rest: lines.slice(end + 1) };
}
