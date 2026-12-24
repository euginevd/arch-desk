import type { Task } from "@arch-desk/schemas";
import { agentName } from "./board.ts";
import { onlyBuiltIn } from "./built-in.ts";
import type { Db } from "./db.ts";

// How often reviewers say an agent's findings are right or wrong, on designs people really sent in.
// The evaluations use designs with known problems, so this is the other half of the picture.

export const MARK_DAYS = 180;
/** With fewer marks than this, a share means nothing, so nobody shows one. */
export const MARKS_NEEDED = 10;

export interface Marks {
  right: number;
  wrong: number;
}
export interface RealMarks extends Marks {
  /** Marks on what the built-in checks found. They say nothing about the AI, so they're apart. */
  builtIn: number;
  days: number;
  needs: number;
}

/** Each finding counts once in `all`, and once for every agent that raised it. */
export async function realMarks(
  db: Db,
  orgId: string,
): Promise<{ all: RealMarks; byAgent: Map<string, Marks> }> {
  // A review made in a coding agent only claims what it used, so its marks are left out.
  const { rows } = await db.query<{ right: boolean; raisedBy: string[] | null; tasks: Task[] }>(
    `SELECT m.is_right AS right, f.body -> 'raisedBy' AS "raisedBy", r.tasks
       FROM finding_marks m
       JOIN design_reviews r ON r.id = m.review_id
       JOIN design_findings f ON f.review_id = m.review_id AND f.id = m.finding_id
      WHERE r.org_id = $1 AND m.marked_at > now() - $2 * interval '1 day'
        AND NOT EXISTS (SELECT 1 FROM loaded_reviews l WHERE l.review_id = r.id)`,
    [orgId, MARK_DAYS],
  );
  const all: RealMarks = { right: 0, wrong: 0, builtIn: 0, days: MARK_DAYS, needs: MARKS_NEEDED };
  const byAgent = new Map<string, Marks>();
  for (const { right, raisedBy, tasks } of rows) {
    const agents = new Set((raisedBy ?? []).map(agentName));
    // One a person added isn't an agent's.
    if (!agents.size) continue;
    const answered = (name: string) =>
      tasks
        .filter(({ agent, status }) => status === "done" && agentName(agent) === name)
        .map(({ model }) => model);
    // One whose record doesn't say what answered counts for neither.
    const known = [...agents].filter((name) => answered(name).length > 0);
    const byModel = known.filter((name) => !onlyBuiltIn(answered(name)));
    if (!byModel.length) {
      if (known.length) all.builtIn += 1;
      continue;
    }
    const said = right ? "right" : "wrong";
    all[said] += 1;
    for (const name of byModel) {
      const marks = byAgent.get(name) ?? { right: 0, wrong: 0 };
      marks[said] += 1;
      byAgent.set(name, marks);
    }
  }
  return { all, byAgent };
}
