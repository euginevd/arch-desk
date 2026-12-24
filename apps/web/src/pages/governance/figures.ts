import type { ConditionRow, DecisionRow, Exception, Standards } from "../../api";
import { count } from "../decisions/words";
import { quarters, signedDay } from "./periods";

// How deciding is going, in four numbers, and the same in words to send on. It counts signed
// decisions only, because that's all an architect reads.

export interface Figure {
  label: string;
  n: string;
  says: string;
  /** It's a number to do something about. */
  look?: boolean;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function middle(all: readonly number[]): number | null {
  const sorted = [...all].sort((a, b) => a - b);
  const at = Math.floor(sorted.length / 2);
  const high = sorted[at];
  if (high === undefined) return null;
  return sorted.length % 2 ? high : ((sorted[at - 1] ?? high) + high) / 2;
}

/** "40 min", "5 hours" or "3 days". */
export function lasting(ms: number): string {
  if (ms < HOUR) return `${String(Math.max(1, Math.round(ms / 60_000)))} min`;
  if (ms < 2 * DAY) return count(Math.round(ms / HOUR), "hour");
  return count(Math.round(ms / DAY), "day");
}

/** What was signed this quarter and the one before, counted by the date in Sydney. */
function byQuarter(signed: readonly DecisionRow[], now: Date) {
  return quarters(now)
    .slice(0, 2)
    .map((quarter) => {
      const rows = signed.filter(({ record }) => {
        const on = record.signature && signedDay(record.signature.at);
        return on && on >= quarter.from && on <= quarter.to;
      });
      const took = rows.flatMap(({ record }) =>
        record.signature ? [Date.parse(record.signature.at) - Date.parse(record.submittedAt)] : [],
      );
      const rejected = rows.filter(({ record }) => record.result === "reject").length;
      return {
        label: quarter.label,
        signed: rows.length,
        rejected,
        approved: rows.length - rejected,
        first: rows.filter((r) => r.record.result !== "reject" && r.record.versions.design === 1)
          .length,
        took: middle(took),
      };
    });
}

/** Risks and conditions still open with nobody named to answer for them. */
export const unowned = (conditions: readonly ConditionRow[], exceptions: readonly Exception[]) => ({
  conditions: conditions.filter((each) => !each.done && !each.accountable),
  exceptions: exceptions.filter((each) => each.state !== "closed" && !each.riskOwner),
});

export function figuresOf(
  signed: readonly DecisionRow[],
  conditions: readonly ConditionRow[],
  exceptions: readonly Exception[],
  now = new Date(),
): Figure[] {
  const [here, before] = byQuarter(signed, now);
  if (!here || !before) return [];
  const none = unowned(conditions, exceptions);
  const alone = none.conditions.length + none.exceptions.length;
  return [
    {
      label: "Signed this quarter",
      n: String(here.signed),
      says: `${String(here.approved)} approved, ${String(here.rejected)} rejected`,
    },
    {
      label: "Time to decide",
      n: here.took === null ? "None yet" : lasting(here.took),
      says:
        before.took === null
          ? "usually, from submitted to signed"
          : `usually. It was ${lasting(before.took)} last quarter`,
    },
    {
      label: "Approved first time",
      n: here.signed ? `${String(here.first)} of ${String(here.signed)}` : "None yet",
      says: "on the first version sent",
    },
    {
      label: "Without an owner",
      n: String(alone),
      says: alone
        ? [
            none.conditions.length && count(none.conditions.length, "condition"),
            none.exceptions.length && count(none.exceptions.length, "exception"),
          ]
            .filter(Boolean)
            .join(" and ") + " with no owner"
        : "every condition and exception has an owner",
      look: alone > 0,
    },
  ];
}

/** Each project team: what was signed for it, and what it still owes. */
export function teamsOf(signed: readonly DecisionRow[], conditions: readonly ConditionRow[]) {
  return [...new Set(signed.map((each) => each.team))]
    .map((team) => {
      const own = signed.filter((each) => each.team === team);
      const owed = conditions.filter((each) => each.team === team && !each.done);
      return {
        team,
        signed: own.length,
        first: own.filter((r) => r.record.result !== "reject" && r.record.versions.design === 1)
          .length,
        owed: owed.length,
        late: owed.filter((each) => each.state === "late").length,
      };
    })
    .sort((a, b) => b.late - a.late || b.signed - a.signed || a.team.localeCompare(b.team));
}

/** The page in a few plain lines, to paste in an email. */
export function summaryOf(input: {
  company: string;
  says: string;
  figures: readonly Figure[];
  rules: Standards | null;
  now?: Date;
}): string {
  const { company, says, figures, rules, now = new Date() } = input;
  const missed = (rules?.rules ?? [])
    .filter((rule) => rule.coverage.findings > 0)
    .sort((a, b) => b.coverage.findings - a.coverage.findings)
    .slice(0, 3);
  return [
    `${company}: architecture decisions, ${quarters(now)[0]?.label ?? ""}`,
    "",
    `${says}.`,
    "",
    ...figures.map((each) => `- ${each.label}: ${each.n} (${each.says})`),
    ...(missed.length
      ? [
          "",
          "Rules designs miss most:",
          ...missed.map((r) => `- ${r.name}: ${count(r.coverage.findings, "finding")}`),
        ]
      : []),
  ].join("\n");
}
