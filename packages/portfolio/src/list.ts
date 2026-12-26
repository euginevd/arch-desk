import type { PlanTotal, System, SystemGap } from "@arch-desk/schemas";

// The list of systems as the planners read it, and the sums code does on it. A blank says "blank",
// so nobody has to work out whether a figure is missing or was left out by mistake.

/** The systems a plan has to decide on. A retired one only stays in the list to be known about. */
export const running = (systems: readonly System[]): System[] =>
  systems.filter((each) => each.lifecycle !== "retired");

const blank = (value: string | null) => value ?? "blank";

/** One system's entry. Evidence has to be copied from here. */
export const entry = (system: System): string =>
  [
    `${system.code}: ${system.name}`,
    `company: ${blank(system.company)}`,
    `owner: ${blank(system.owner)}`,
    `lifecycle: ${blank(system.lifecycle)}`,
    `runs on: ${blank(system.runsOn)}`,
    `data class: ${blank(system.dataClass)}`,
    `recovery tier: ${blank(system.recoveryTier)}`,
    `yearly cost: ${system.yearlyCost === null ? "blank" : `${String(system.yearlyCost)} dollars`}`,
    `end of life: ${blank(system.endOfLife)}`,
    ...(system.path === null ? ["source: a design signed in arch-desk, not in the list yet"] : []),
    `what it does: ${blank(system.about)}`,
  ].join("\n");

export const listText = (systems: readonly System[]): string => systems.map(entry).join("\n\n");

/** Adds up what these systems cost. One with no figure is named, never counted as nothing. */
export const total = (systems: readonly System[]): PlanTotal => ({
  known: Math.round(systems.reduce((sum, each) => sum + (each.yearlyCost ?? 0), 0) * 100) / 100,
  missing: systems.filter((each) => each.yearlyCost === null).map((each) => each.code),
});

/** Days from one date to another. Below zero once it has passed. */
export const daysTo = (today: string, date: string): number =>
  Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

/** How far ahead an end-of-life date has to be raised. */
export const SOON_DAYS = 365;
/** Systems whose support has ended, or ends within a year. */
export const endingSoon = (systems: readonly System[], today: string): System[] =>
  running(systems).filter(
    (each) => each.endOfLife !== null && daysTo(today, each.endOfLife) <= SOON_DAYS,
  );

/** The systems with a blank, by field. A retired one needs nothing filled in. */
export const gapsByField = (systems: readonly System[]): Record<SystemGap, string[]> => {
  const blank = (field: SystemGap) =>
    running(systems)
      .filter((each) => each[field] === null)
      .map((each) => each.code);
  return { owner: blank("owner"), yearlyCost: blank("yearlyCost"), endOfLife: blank("endOfLife") };
};
