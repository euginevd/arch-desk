import type { Place } from "./board.ts";
import type { Designs } from "./designs.ts";

/** One design without a decision yet, as someone who oversees them all sees it. */
export interface DesignProgress extends Pick<
  Place,
  "status" | "since" | "days" | "stuck" | "answerIn" | "dueOn"
> {
  id: string;
  name: string;
  team: string;
  version: number;
  /** Who has it now, in words. */
  who: string;
  /** Set when a reviewer sent its latest version back. */
  sentBack: { by: string; at: string; reasons: string } | null;
}

/** Every design still waiting for a decision, the longest wait first. */
export async function progressOf(store: Designs, orgId: string): Promise<DesignProgress[]> {
  const [all, returned] = await Promise.all([
    store.list(orgId),
    store.decisions(orgId, { statuses: ["sent-back"] }),
  ]);
  return all
    .filter((design) => design.column !== "signed")
    .map(({ id, name, team, version, status, since, days, stuck, answerIn, dueOn, who }) => ({
      ...{ id, name, version, status, since, days, stuck, answerIn, dueOn },
      team: team.name,
      who: who.says,
      sentBack:
        returned.find(({ record }) => record.designId === id && record.versions.design === version)
          ?.sentBack ?? null,
    }))
    .sort((a, b) => a.since.localeCompare(b.since));
}
