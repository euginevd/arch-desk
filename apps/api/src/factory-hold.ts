import type { Db } from "./db.ts";

// What holds a release: someone stopped every build, or this one isn't finished (factory.ts).

export type BuildStatus =
  "working" | "look" | "approval" | "stuck" | "held" | "released" | "stopped";

const iso = (at: Date) => new Date(at).toISOString();

/** Who stopped every build, and why. Null: nobody has. */
export async function holdOf(db: Db, orgId: string) {
  const { rows } = await db.query<{ id: string; by: string; at: Date; why: string }>(
    `SELECT h.id, p.name AS by, h.at, h.why FROM factory_holds h JOIN people p ON p.id = h.by_id
      WHERE h.org_id = $1 AND h.lifted_at IS NULL`,
    [orgId],
  );
  const [row] = rows;
  return row ? { id: row.id, by: row.by, at: iso(row.at), why: row.why } : null;
}

/**
 * Why a request can't have its results accepted or go live: its build isn't finished, or every
 * release is held. It counts with the module off too, so switching it off isn't a way round.
 */
export async function releaseHeld(
  db: Db,
  orgId: string,
  requestId: string,
): Promise<string | null> {
  const { rows } = await db.query<{ status: BuildStatus }>(
    "SELECT status FROM factory_builds WHERE org_id = $1 AND request_id = $2 ORDER BY started_at DESC LIMIT 1",
    [orgId, requestId],
  );
  const [build] = rows;
  // A build that was stopped leaves the team to build it themselves.
  if (!build || build.status === "stopped") return null;
  if (await holdOf(db, orgId)) return "Every Software Factory release is held for now.";
  return build.status === "released"
    ? null
    : "Software Factory is still building it. Wait for its release, or stop the build.";
}
