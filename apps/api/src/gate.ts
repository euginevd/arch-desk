import {
  above,
  type DesignFile,
  gate,
  GATE_SCORE,
  type GateScore,
  type Marking,
  MARKING_WORDS,
  markingOf,
  MARKINGS,
  type Stop,
  Unreadable,
  Unsafe,
  whyNot,
} from "@arch-desk/checks";
import { z } from "zod";
import type { Db } from "./db.ts";
import type { Worker } from "./roles.ts";
import { BadBody, check, json, type On } from "./work.ts";

// The first gate, as the app uses it: anything typed or uploaded goes through here before a model
// can read it. The checks themselves are in packages/checks and call no model. This keeps a record of
// each stop for the Security page, and holds the one setting an administrator has.

/** Where something was typed or sent. */
export type Place = "upload" | "design" | "draft" | "desk" | "question" | "note";
type Who = Pick<Worker, "id" | "orgId">;

/** What a new organisation starts with. Most of a bank's designs are marked Confidential. */
export const FIRST_LIMIT: Marking = "confidential";
/** The ways to reach a model. Only the first is connected for now. */
export const ROUTES = ["anthropic", "bedrock-au", "local"] as const;
export type Route = (typeof ROUTES)[number];
/** The one in use. When an organisation can pick its route, this is what changes. */
export const routeInUse = (): Promise<Route> => Promise.resolve("anthropic");

export interface GateEvent {
  at: string;
  by: string | null;
  place: Place;
  aim: "injection" | "secret" | "personal" | "marking" | "file";
  kind: string;
  hidden: boolean;
  outcome: "stopped" | "removed" | "kept";
}
export interface GateView {
  /** In the last 30 days. */
  stopped: number;
  kept: number;
  /** The latest first, with none of the words. */
  events: GateEvent[];
  score: GateScore;
}
const EVENTS = 20;

/** Every piece of text in this, however deep. */
export function wordsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(wordsIn) : [];
}

export function inputGate(db: Db) {
  const record = async (
    { id, orgId }: Who,
    place: Place,
    all: readonly Pick<GateEvent, "aim" | "kind" | "hidden">[],
    outcome: GateEvent["outcome"] = "stopped",
    /** The transaction it belongs to. A stop has none, so it's kept when the request is refused. */
    tx: Db = db,
  ): Promise<void> => {
    for (const { aim, kind, hidden } of all) {
      await tx.query(
        `INSERT INTO gate_events (org_id, person_id, place, aim, kind, hidden, outcome)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [orgId, id, place, aim, kind, hidden, outcome],
      );
    }
  };
  const asEvents = (stops: readonly Stop[]) =>
    stops.map(({ group, kind, hidden }) => ({ aim: group, kind, hidden }));

  async function limits(orgId: string, tx: Db = db): Promise<Record<Route, Marking>> {
    const { rows } = await tx.query<{ route: string; highest: Marking }>(
      "SELECT route, highest FROM gate_markings WHERE org_id = $1",
      [orgId],
    );
    const set = new Map(rows.map((row) => [row.route, row.highest]));
    return Object.fromEntries(
      ROUTES.map((route) => [route, set.get(route) ?? FIRST_LIMIT]),
    ) as Record<Route, Marking>;
  }

  /** Why something with this marking can't go to the AI, or null. */
  async function whyMarked(
    orgId: string,
    marking: Marking | null,
    tx: Db = db,
  ): Promise<string | null> {
    if (!marking) return null;
    const highest = (await limits(orgId, tx))[await routeInUse()];
    return above(marking, highest)
      ? `It's marked ${MARKING_WORDS[marking]}, and only documents up to ${MARKING_WORDS[highest]} can go to the AI here. Ask an admin if that's wrong for this one.`
      : null;
  }

  /** Refuses typed words that shouldn't go to a model, and says why. */
  async function words(
    who: Who,
    place: Place,
    ...all: (string | null | undefined)[]
  ): Promise<void> {
    const stops = all.flatMap((each) => (each ? gate(each) : []));
    const why = whyNot(stops[0]);
    if (why === null) return;
    await record(who, place, asEvents(stops));
    throw new BadBody(why);
  }

  return {
    record: (
      who: Who,
      place: Place,
      stops: readonly Stop[],
      outcome?: GateEvent["outcome"],
      tx?: Db,
    ) => record(who, place, asEvents(stops), outcome, tx),
    limits,
    whyMarked,

    words,

    /**
     * The same, for something an agent wrote and a person can change. Only what they changed is
     * checked, so an agent's own quote of a planted instruction never stops them signing.
     */
    changed(who: Who, place: Place, was: unknown, now: unknown): Promise<void> {
      const before = new Set(wordsIn(was));
      return words(who, place, ...wordsIn(now).filter((each) => !before.has(each)));
    },

    /** Runs whatever reads a file, and keeps a record when the file isn't safe to open. */
    async reading<T>(who: Who, work: () => Promise<T>): Promise<T> {
      try {
        return await work();
      } catch (error) {
        if (error instanceof Unsafe) {
          await record(who, "upload", [{ aim: "file", kind: "file", hidden: false }]);
        }
        throw error;
      }
    },

    /** The files' marking, once it's one that may go. Nothing has been saved when it isn't. */
    async marking(who: Who, files: readonly DesignFile[]): Promise<Marking | null> {
      const marking = markingOf(files);
      const why = await whyMarked(who.orgId, marking);
      if (why === null) return marking;
      await record(who, "upload", [{ aim: "marking", kind: marking ?? "", hidden: false }]);
      throw new Unreadable(`${why} Nothing was saved.`);
    },

    async view(orgId: string): Promise<GateView> {
      const [counts, events] = await Promise.all([
        db.query<{ stopped: number; kept: number }>(
          `SELECT count(*) FILTER (WHERE outcome = 'stopped')::int AS stopped,
                  count(*) FILTER (WHERE outcome = 'kept')::int AS kept
             FROM gate_events WHERE org_id = $1 AND at > now() - interval '30 days'`,
          [orgId],
        ),
        db.query<Omit<GateEvent, "at"> & { at: Date }>(
          `SELECT e.at, p.name AS by, e.place, e.aim, e.kind, e.hidden, e.outcome
             FROM gate_events e LEFT JOIN people p ON p.id = e.person_id
            WHERE e.org_id = $1 ORDER BY e.id DESC LIMIT $2`,
          [orgId, EVENTS],
        ),
      ]);
      return {
        stopped: counts.rows[0]?.stopped ?? 0,
        kept: counts.rows[0]?.kept ?? 0,
        events: events.rows.map((row) => ({ ...row, at: new Date(row.at).toISOString() })),
        score: GATE_SCORE,
      };
    },

    setLimit: ({ id, orgId }: Who, route: Route, highest: Marking): Promise<void> =>
      db.transaction(async (tx) => {
        const from = (await limits(orgId, tx))[route];
        if (from === highest) return;
        await tx.query(
          `INSERT INTO gate_markings (org_id, route, highest) VALUES ($1, $2, $3)
           ON CONFLICT (org_id, route) DO UPDATE SET highest = EXCLUDED.highest`,
          [orgId, route, highest],
        );
        await tx.query(
          `INSERT INTO audit_log (actor_id, org_id, action, detail)
           VALUES ($1, $2, 'models.marking', $3::jsonb)`,
          [id, orgId, JSON.stringify({ route, from, to: highest })],
        );
      }),
  };
}

const LimitSchema = z.strictObject({ route: z.enum(ROUTES), highest: z.enum(MARKINGS) });

export function gateRoutes(on: On, db: Db) {
  const store = inputGate(db);
  on("GET", "/gate", "guardrails.manage", async (c) =>
    c.json(await store.view(c.get("worker").orgId)),
  );
  const markings = async (orgId: string) => ({
    inUse: await routeInUse(),
    limits: await store.limits(orgId),
  });
  on("GET", "/settings/markings", "guardrails.manage", async (c) =>
    c.json(await markings(c.get("worker").orgId)),
  );
  on("PUT", "/settings/markings", "guardrails.manage", async (c) => {
    const { route, highest } = check(LimitSchema, await json(c));
    await store.setLimit(c.get("worker"), route, highest);
    return c.json(await markings(c.get("worker").orgId));
  });
}
