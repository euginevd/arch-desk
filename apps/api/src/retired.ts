import type { Db } from "./db.ts";

// What's been switched off. Retiring a system is a request like any other, so its last step says when it
// went. Plain code finds which system it was from what the request says. Nothing is guessed: when it
// could be more than one, none is marked.

interface Retirement {
  /** The request's name and words, where the system is named. */
  said: string;
  /** The day it was done, or null while it is still to come. */
  on: string | null;
  /** The design that says how to retire it. It isn't a system of its own. */
  design: string | null;
}

/** Every retirement someone has backed. */
export async function retirements(db: Db, orgId: string): Promise<Retirement[]> {
  const { rows } = await db.query<{
    title: string | null;
    words: string;
    design_id: string | null;
    done_on: string | null;
  }>(
    `SELECT r.title, r.words, q.design_id,
            (SELECT (max(a.at) AT TIME ZONE 'Australia/Sydney')::date::text FROM request_approvals a
              WHERE a.request_id = r.id AND a.step = 'live' AND a.agreed) AS done_on
       FROM requests r LEFT JOIN business_requirements q ON q.request_id = r.id
      WHERE r.org_id = $1 AND r.kind = 'retire' AND r.status = 'decided'`,
    [orgId],
  );
  return rows.map(({ title, words, design_id, done_on }) => ({
    ...{ said: `${title ?? ""}\n${words}`, on: done_on, design: design_id },
  }));
}

const plain = (words: string) =>
  ` ${words
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** The one system it names, by its code or else by its whole name, or null. */
export function namedIn(
  said: string,
  systems: readonly { code: string; name: string }[],
): string | null {
  const words = plain(said);
  const only = (found: readonly { code: string }[]) =>
    found.length === 1 ? (found[0]?.code ?? null) : null;
  const coded = systems.filter(({ code }) => words.includes(plain(code)));
  if (coded.length) return only(coded);
  const called = systems.filter(({ name }) => words.includes(plain(name)));
  // "Room booking" is inside "Room booking page", and the longer one is what they wrote.
  const longest = Math.max(...called.map(({ name }) => plain(name).length));
  return only(called.filter(({ name }) => plain(name).length === longest));
}

/** The day each system was switched off, by its code. */
export function retiredOn(
  done: readonly { said: string; on: string | null }[],
  systems: readonly { code: string; name: string }[],
): Map<string, string> {
  return new Map(
    done.flatMap(({ said, on }): [string, string][] => {
      const code = on && namedIn(said, systems);
      return code ? [[code, on]] : [];
    }),
  );
}
