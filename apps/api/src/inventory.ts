import type { System } from "@arch-desk/schemas";
import type { Db } from "./db.ts";
import { designs } from "./designs.ts";
import { retiredOn, retirements } from "./retired.ts";
import { rules } from "./rules.ts";

// Every system the organisation runs or has approved (docs/planners.md 2, step 1): the list from
// Git, then each signed design that isn't in it yet. Plain code. Nothing here is guessed.

export interface Inventory {
  /** The version of the rules the list came with. */
  version: number;
  systems: System[];
  /** Files in the list that couldn't be read. */
  problems: string[];
}

/** What it does, in a sentence. The rest of a decision's summary is for whoever was deciding. */
const firstSentence = (words: string) => /^.+?[.!?](?=\s|$)/s.exec(words)?.[0] ?? words;

export function inventory(db: Db) {
  return {
    async load(orgId: string, version: number): Promise<Inventory> {
      const [list, signed, going, retiring] = await Promise.all([
        rules(db).systems(orgId, version),
        designs(db).decisions(orgId, { statuses: ["signed"] }),
        // How far the build of each one is, from its request (delivery.ts).
        db.query<{
          design_id: string;
          live_at: string | null;
          building: boolean;
          sponsor: string | null;
        }>(
          `SELECT q.design_id, s.name AS sponsor, y.lead_id IS NOT NULL AS building,
                  (SELECT (max(a.at) AT TIME ZONE 'Australia/Sydney')::date::text FROM request_approvals a
                    WHERE a.request_id = q.request_id AND a.step = 'live' AND a.agreed) AS live_at
             FROM business_requirements q
             JOIN requests r ON r.id = q.request_id LEFT JOIN people s ON s.id = r.sponsor_id
             LEFT JOIN request_delivery y ON y.request_id = q.request_id
            WHERE q.org_id = $1 AND q.design_id IS NOT NULL`,
          [orgId],
        ),
        retirements(db, orgId),
      ]);
      // A file can name the design it was built from. Then it's one system, not two.
      const built = new Set(list.systems.map((each) => each.design));
      const added = signed.flatMap(({ record }): System[] => {
        const at = going.rows.find((each) => each.design_id === record.designId);
        // The design that says how to switch something off isn't a system.
        const ends = retiring.some((each) => each.design === record.designId);
        return ends || built.has(record.designId)
          ? []
          : [
              {
                code: record.designId,
                name: record.designName,
                company: null,
                // Whoever sponsored it has its money and its result.
                owner: at?.sponsor ?? null,
                lifecycle: at?.live_at ? "in use" : at?.building ? "being built" : "blueprint",
                runsOn: null,
                dataClass: null,
                recoveryTier: null,
                yearlyCost: null,
                endOfLife: null,
                ...{ planned: null, phaseOut: null, plan: null },
                live: at?.live_at ?? null,
                about: firstSentence(record.summary),
                design: record.designId,
                path: null,
              },
            ];
      });
      added.sort((a, b) => (a.code < b.code ? -1 : 1));
      const all = [...list.systems, ...added];
      const off = retiredOn(retiring, all);
      const systems = all.map((each): System => {
        const on = off.get(each.code);
        return on ? { ...each, lifecycle: "retired", endOfLife: on } : each;
      });
      return { version, systems, problems: list.problems };
    },
  };
}
