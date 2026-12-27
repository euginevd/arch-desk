import type { Tone } from "@arch-desk/ui";
import type {
  PlanFinding,
  PlanResult,
  PlanStatus,
  PlanStep,
  PlanTotal,
  PortfolioSystem,
} from "../../api";
import { day } from "../../when";

/** "$420,000". The exact figure from the list, never a rounded one. */
export const dollars = (amount: number) => `$${amount.toLocaleString("en-AU")}`;

/** A planner's own sentence, with its dates and dollars written as they are on the rest of the page. */
export const tidy = (text: string) =>
  text
    .replace(/\b\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g, day)
    .replace(/\b(\d{4,12}) dollars\b/g, (_, amount: string) => dollars(Number(amount)));

export const RESULT: Record<PlanResult, string> = {
  keep: "Keep",
  improve: "Improve",
  replace: "Replace",
  retire: "Retire",
};
export const RESULTS = Object.keys(RESULT) as PlanResult[];

export const KIND: Record<PlanFinding["kind"], string> = {
  "double-up": "Double-up",
  "technical-debt": "Technical debt",
  "end-of-life": "End of life",
};

export const STATUS: Record<PlanStatus, { tone: Tone; says: string }> = {
  queued: { tone: "info", says: "In line" },
  running: { tone: "info", says: "Being planned" },
  stopped: { tone: "bad", says: "Stopped" },
  draft: { tone: "warn", says: "Ready to sign" },
  "sent-back": { tone: "warn", says: "Sent back" },
  signed: { tone: "good", says: "Signed" },
  superseded: { tone: "neutral", says: "Replaced" },
};
export const isMoving = (status: PlanStatus | undefined) =>
  status === "queued" || status === "running";

/** The day has gone by. */
export const isPast = (date: string) => Date.parse(date) < Date.now();

const GAP: Record<PortfolioSystem["gaps"][number], string> = {
  owner: "No owner",
  yearlyCost: "No cost",
  endOfLife: "No end date",
};

/** What's flagged about a system: what's missing, what's ending, then what the planners found. */
export function flagsOf(
  system: PortfolioSystem,
  findings: readonly PlanFinding[],
): { says: string; tone: Tone }[] {
  const own = findings.filter((each) => each.systems.includes(system.code));
  const past = system.endOfLife !== null && isPast(system.endOfLife);
  return [
    ...(system.ending && system.endOfLife
      ? [
          {
            says: `${past ? "Ended" : "Ends"} ${day(system.endOfLife)}`,
            tone: past ? ("bad" as const) : ("warn" as const),
          },
        ]
      : []),
    ...(system.listed ? [] : [{ says: "Not in the list", tone: "warn" as const }]),
    ...system.gaps.map((gap) => ({ says: GAP[gap], tone: "warn" as const })),
    ...(["double-up", "technical-debt"] as const)
      .filter((kind) => own.some((each) => each.kind === kind))
      .map((kind) => ({ says: KIND[kind], tone: "neutral" as const })),
  ];
}

/** A total, and what it leaves out. */
export const totalSays = ({ known, missing }: PlanTotal) =>
  `${dollars(known)}${missing.length ? `, ${String(missing.length)} not known` : ""}`;

/** "R-02" is step 2. */
export const stepNumber = (id: string) => Number(id.replace(/\D/g, ""));

export interface Placed {
  step: PlanStep;
  /** From 0. A step goes one column after the last one it waits for. */
  column: number;
  row: number;
}

/** Where each step goes on the picture: side by side when they can happen at the same time. */
export function placed(steps: readonly PlanStep[]): Placed[] {
  const columns = new Map<string, number>();
  const rows: number[] = [];
  // A step only waits for ones before it, so one pass is enough.
  return steps.map((step) => {
    const column = Math.max(-1, ...step.waitsFor.map((id) => columns.get(id) ?? -1)) + 1;
    columns.set(step.id, column);
    const row = rows[column] ?? 0;
    rows[column] = row + 1;
    return { step, column, row };
  });
}

const WAVES = ["First", "Next", "Then", "After that"];
export const waveName = (column: number) => WAVES[column] ?? "Later";
