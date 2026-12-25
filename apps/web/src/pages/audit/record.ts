import type { AuditPage, Me } from "../../api";
import { href } from "../../route";

type Entry = AuditPage["entries"][number];

/** The page behind an entry that isn't about one record, by how its action starts. */
const PAGES: readonly (readonly [
  start: string,
  needs: string,
  at: readonly string[],
  says: string,
])[] = [
  ["rules.connect", "connections.read", ["connections"], "Connections"],
  ["rules.disconnect", "connections.read", ["connections"], "Connections"],
  ["rules.", "rules.publish", ["standards"], "Rules"],
  ["person.", "people.manage", ["settings", "people"], "People and roles"],
  ["team.", "people.manage", ["settings", "people"], "People and roles"],
  ["module.", "teams.manage", ["settings", "features"], "Features"],
  ["models.budget", "models.budget", ["agents", "cost"], "Cost"],
  ["models.", "models.manage", ["settings", "model"], "AI model"],
  ["workspace.", "workspace.manage", ["settings", "workspace"], "Workspace"],
  ["templates.", "workspace.manage", ["settings", "workspace"], "Workspace"],
];

const RECORD = { decision: "decisions", exception: "decisions", design: "designs" } as const;

/** Where an entry leads and what that's called, or null when this person has nowhere to go. */
export function opens({ action, record }: Entry, me: Me): { to: string; says: string } | null {
  if (record) return { to: href(RECORD[record.kind], record.id), says: record.id };
  const page = PAGES.find(([start, needs]) => action.startsWith(start) && me.can.includes(needs));
  return page ? { to: href(...page[2]), says: page[3] } : null;
}
