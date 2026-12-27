import type { LiveSystem } from "../api";
import { day } from "../when";

/** What somebody has to do about a system. Amber only when it's now. */
export function statusOf({ nearEnd, dates, decision, lifecycle }: LiveSystem): {
  tone?: "warn" | "info";
  says: string;
} {
  if (decision?.state === "due") return { tone: "warn", says: "Decision to check" };
  if (nearEnd && dates.endOfLife) {
    const over = dates.endOfLife < new Date().toISOString().slice(0, 10);
    return { tone: "warn", says: over ? "Support has ended" : "Ends within a year" };
  }
  if (lifecycle === "retired") return { says: "Switched off" };
  if (decision) {
    const says = `Check on ${day(decision.dueOn)}`;
    return decision.state === "soon" ? { tone: "info", says } : { says };
  }
  return { says: "Nothing due" };
}

export interface Coming {
  system: LiveSystem;
  kind: "building" | "live" | "phase-out" | "ends";
  on: string | null;
}

/** What's being built now, then what each half of the next two years brings, from each one's dates. */
export function comingIn(
  systems: readonly LiveSystem[],
  now: Date,
): { title: string; items: Coming[] }[] {
  const all = systems
    .filter((each) => each.lifecycle !== "retired")
    .flatMap((system): Coming[] => {
      const { planned, live, phaseOut, endOfLife } = system.dates;
      return [
        ...(planned && !live ? [{ system, kind: "live" as const, on: planned }] : []),
        ...(phaseOut ? [{ system, kind: "phase-out" as const, on: phaseOut }] : []),
        ...(endOfLife ? [{ system, kind: "ends" as const, on: endOfLife }] : []),
      ];
    });
  const from = now.getFullYear() * 2 + (now.getMonth() < 6 ? 0 : 1);
  const halves = [0, 1, 2, 3].map((ahead) => {
    const half = from + ahead;
    const [year, second] = [Math.floor(half / 2), half % 2 === 1];
    const [first, last] = second
      ? [`${String(year)}-07-01`, `${String(year)}-12-31`]
      : [`${String(year)}-01-01`, `${String(year)}-06-30`];
    return {
      title: `${second ? "Second" : "First"} half of ${String(year)}`,
      items: all
        .filter(({ on }) => on !== null && on >= first && on <= last)
        .sort((a, b) => (a.on ?? "").localeCompare(b.on ?? "")),
    };
  });
  return [
    {
      title: "Being built now",
      items: systems
        .filter(({ lifecycle }) => lifecycle === "being built")
        .map((system) => ({ system, kind: "building", on: null })),
    },
    ...halves,
  ];
}
