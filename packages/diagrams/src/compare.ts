import { type Flowchart, flowchart } from "./flowchart.ts";

// What changed between two versions of a diagram. Boxes are matched by the words on them, because
// the short names in the code can change without anything moving.

export interface DiagramChange {
  is: "added" | "removed" | "changed";
  /** In words, such as "Case system to Triage agent: alert". */
  what: string;
  /** For one that changed: what it said before. */
  before?: string;
}

const key = (words: string) => words.toLowerCase().replace(/\s+/g, " ").trim();

/** Each thing in it, by what makes it the same thing, with the rest in words. */
function things({ boxes, arrows }: Flowchart): Map<string, { name: string; says: string }> {
  const found = new Map<string, { name: string; says: string }>();
  for (const { label, zone } of boxes) {
    found.set(`box ${key(label)}`, { name: label, says: zone && `inside ${zone}` });
  }
  for (const { from, to, label } of arrows) {
    const id = `arrow ${key(from.label)} > ${key(to.label)}`;
    const says = [found.get(id)?.says, label].filter(Boolean).join(", ");
    found.set(id, { name: `${from.label} to ${to.label}`, says });
  }
  return found;
}
const words = ({ name, says }: { name: string; says: string }) =>
  says ? `${name}: ${says}` : name;

/** null when either one can't be read, so nobody is told that nothing changed. */
export function compareDiagrams(before: string, after: string): DiagramChange[] | null {
  const [was, now] = [flowchart(before), flowchart(after)];
  if (!was || !now) return null;
  const [old, fresh] = [things(was), things(now)];
  return [
    ...[...fresh].flatMap(([id, each]): DiagramChange[] => {
      const same = old.get(id);
      if (!same) return [{ is: "added", what: words(each) }];
      return key(same.says) === key(each.says)
        ? []
        : [{ is: "changed", what: words(each), before: words(same) }];
    }),
    ...[...old].flatMap(([id, each]): DiagramChange[] =>
      fresh.has(id) ? [] : [{ is: "removed", what: words(each) }],
    ),
  ];
}
