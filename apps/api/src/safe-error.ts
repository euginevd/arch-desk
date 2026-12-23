// What the log may say about an error. A database error quotes the row that failed, and a model's
// error quotes what it was asked, so an error's own words can hold a design. The log gets what kind
// of error it was and where it happened, which is enough to find it.

export interface SafeError {
  name: string;
  /** A database's, Node's or an HTTP error's code. */
  code?: string;
  table?: string;
  constraint?: string;
  status?: number;
  /** Where it was thrown: files and lines, with no words from the error. */
  at?: string[];
  cause?: SafeError;
}

// A code, a table or a constraint is one short word. Anything else could be someone's text.
const word = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value) ? value : undefined;

const FRAMES = 6;
const FRAME = /^\s+at .*?((?:[\w.@-]+\/)*[\w.@-]+:\d+:\d+)\)?$/;

export function safeError(error: unknown, depth = 0): SafeError {
  if (!(error instanceof Error)) return { name: typeof error };
  const more = error as Error & Record<string, unknown>;
  const status = more.statusCode ?? more.status;
  // The stack starts with the message, which can run over many lines and hold a line that looks like
  // a frame. So the message goes first, and only then the frames are read.
  const stack = (error.stack ?? "").replace(error.message, "");
  const at = stack
    .split("\n")
    .flatMap((line) => FRAME.exec(line.slice(0, 500))?.[1] ?? [])
    .slice(0, FRAMES);
  const [code, table, constraint] = [word(more.code), word(more.table), word(more.constraint)];
  return {
    name: word(error.name) ?? "Error",
    ...(code ? { code } : {}),
    ...(table ? { table } : {}),
    ...(constraint ? { constraint } : {}),
    ...(typeof status === "number" ? { status } : {}),
    ...(at.length ? { at } : {}),
    ...(error.cause && depth < 3 ? { cause: safeError(error.cause, depth + 1) } : {}),
  };
}

/** The same on one line, for a log that takes words. */
export const errorLine = (error: unknown) => JSON.stringify(safeError(error));
