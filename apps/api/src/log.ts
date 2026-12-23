import type { Db } from "./db.ts";

// The server's and the engine's log: one JSON object on each line. A line holds ids, counts and
// fixed words. It never holds a design's words, a person's name or an error's message, because a
// message can repeat what it was given. The trace is the id that follows a design from intake to
// signature (NFR-05).

export interface LogFields {
  level?: "info" | "warn" | "error";
  /** The design's own id for its whole life here, or a go-live review's. */
  trace?: string | null;
  org?: string;
  person?: string;
  design?: string;
  job?: string;
  /** The kind of job or alert, such as design-review. */
  kind?: string;
  /** What a job works on, such as a review's id. */
  ref?: string;
  alert?: string;
  worker?: string;
  attempt?: number;
  /** An agent and its version. */
  agent?: string;
  model?: string;
  input?: number;
  output?: number;
  /** What a person asked to do, as roles.ts names it, and the route's own pattern. */
  action?: string;
  method?: string;
  route?: string;
  status?: string | number;
  trouble?: string | null;
  ms?: number;
  waitedMs?: number;
  count?: number;
  port?: number;
  /** Fixed words written in this repo, for whoever reads the log. Never anything that was sent in. */
  says?: string;
  /** From failureOf. */
  error?: string;
  code?: string;
  at?: string[];
}
export type Log = (event: string, fields?: LogFields) => void;

/** Writes one line. Errors go to the error stream, and everything else to the output. */
export const log: Log = (event, { level = "info", ...fields } = {}) => {
  const line = JSON.stringify({ time: new Date().toISOString(), level, event, ...fields });
  if (level === "error") console.error(line);
  else console.log(line);
};

/** What's safe to log about an error: its name, its code, and where in our code it happened. */
export function failureOf(error: unknown): Pick<LogFields, "level" | "error" | "code" | "at"> {
  if (!(error instanceof Error)) return { level: "error", error: typeof error };
  const { code } = error as { code?: unknown };
  // The stack starts with the message, which can run over several lines.
  const stack = error.stack ?? "";
  const from = stack.indexOf(error.message) + error.message.length;
  return {
    level: "error",
    error: error.name,
    ...(typeof code === "string" && /^\w{1,40}$/.test(code) ? { code } : {}),
    at: stack
      .slice(from)
      .split("\n")
      .filter((line) => /^\s+at /.test(line))
      .slice(0, 6)
      .map((line) => line.trim()),
  };
}

/** A go-live review has no design here, so its own id is what follows it. */
export const traceFromId = (id: string): string => id.replaceAll("-", "");

/**
 * The design that an id in a path belongs to: its own, or its review's, decision's or exception's.
 * Only what the database has comes back, so nothing typed into an address reaches the log.
 */
export async function traceOf(
  db: Db,
  orgId: string,
  id: string,
): Promise<{ design: string; trace: string } | null> {
  const { rows } = await db.query<{ design: string; trace: string }>(
    `SELECT id AS design, trace_id AS trace FROM designs
      WHERE org_id = $1 AND id IN (
        SELECT $2::text
        UNION ALL SELECT design_id FROM design_reviews WHERE id::text = $2
        UNION ALL SELECT design_id FROM decision_records WHERE id = $2
        UNION ALL SELECT design_id FROM design_exceptions WHERE id = $2)`,
    [orgId, id],
  );
  return rows[0] ?? null;
}
