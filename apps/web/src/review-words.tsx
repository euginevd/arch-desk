import { Badge, type Tone } from "@arch-desk/ui";
import type { DesignResult, DesignSummary } from "./api";
import { count } from "./design-words";
import { day } from "./when";
import "./review-words.css";

// How a named architect's pages say what's at stake in a design, how long there is, and what
// comes first.

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** "two conditions", or only "two". Ten or more is a figure. */
export const inWords = (n: number, noun?: string) =>
  `${NUMBERS[n] ?? String(n)}${noun ? ` ${noun}${n === 1 ? "" : "s"}` : ""}`;
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** As serious as the worst finding that's still open. */
export function riskOf({ serious }: Pick<DesignSummary, "serious">): { tone: Tone; says: string } {
  if (serious.high) return { tone: "bad", says: "High" };
  if (serious.medium) return { tone: "warn", says: "Medium" };
  return { tone: "good", says: "Low" };
}

/** "6 findings · High severity". The severity is the worst of them. */
export function findingsOf({
  serious: { high, medium },
  openFindings,
  accepted,
}: Pick<DesignSummary, "serious" | "openFindings" | "accepted">): string {
  if (!openFindings) {
    return accepted ? `${count(accepted, "finding")} accepted` : "No open findings";
  }
  const level = high ? "High" : medium ? "Medium" : "Low";
  return `${count(openFindings, "finding")} · ${level} severity`;
}

/** What the Chief reviewer suggests. A person decides. */
export const RECOMMENDATION: Record<DesignResult, string> = {
  approve: "The Chief reviewer recommends approval.",
  "approve-with-conditions": "The Chief reviewer recommends approval with conditions.",
  "send-back": "The Chief reviewer recommends changes.",
  reject: "The Chief reviewer recommends rejecting it.",
};

/** "4 working days left". */
const left = (days: number) =>
  days < 0
    ? `${count(-days, "working day")} overdue`
    : days === 0
      ? "Due today"
      : `${count(days, "working day")} left`;

/** The day an answer is due, and how long that leaves. */
export function Due({ design: { dueOn, answerIn } }: { design: DueDesign }) {
  if (dueOn === null || answerIn === null) return null;
  return (
    <span className={answerIn <= 1 ? "due due-soon" : "due"}>
      {day(dueOn)}
      <small>{left(answerIn)}</small>
    </span>
  );
}
type DueDesign = Pick<DesignSummary, "dueOn" | "answerIn">;

/** How serious the findings are. It says nothing about how the review itself is going. */
export function RiskBadge({ design }: { design: Pick<DesignSummary, "serious"> }) {
  const { tone, says } = riskOf(design);
  return <Badge tone={tone}>{says}</Badge>;
}

const rank = ({ serious }: DesignSummary) => (serious.high ? 0 : serious.medium ? 1 : 2);
const overdue = ({ answerIn }: DesignSummary) => Number((answerIn ?? 0) >= 0);
/** Overdue ones first, then the most serious, then the ones due soonest. The server sorts Home the same way. */
export const byPriority = (a: DesignSummary, b: DesignSummary) =>
  overdue(a) - overdue(b) || rank(a) - rank(b) || a.since.localeCompare(b.since);

/**
 * Why a design comes first, in the order byPriority looks at things. null when it's the only one,
 * or nothing sets it apart.
 */
export function whyFirst(first: DesignSummary, others: readonly DesignSummary[]): string | null {
  if (!others.length) return null;
  const { serious, answerIn } = first;
  const late = (answerIn ?? 0) < 0;
  const risk = serious.high
    ? count(serious.high, "high-severity finding")
    : serious.medium
      ? count(serious.medium, "medium-severity finding")
      : null;
  const level = others.filter(
    (each) => overdue(each) === overdue(first) && rank(each) === rank(first),
  );
  // Due the same day, the one that came in first goes first.
  const settles = level.some((each) => each.dueOn === first.dueOn)
    ? "the longest wait"
    : "the earliest due date";
  const reasons = [
    ...(late ? [`${count(-(answerIn ?? 0), "working day")} overdue`] : []),
    ...(risk ? [risk] : []),
    ...(level.length ? [risk ? `${settles} at that level` : settles] : []),
  ];
  return reasons.length ? new Intl.ListFormat("en-AU").format(reasons) : null;
}

/** The first few sentences of a design's own summary, or null when it doesn't start with any. */
export function ledeOf(text: string, most = 260): string | null {
  const [first] = text.trim().split(/\n\s*\n/);
  if (!first || /^[#|>\-*`]/.test(first)) return null;
  let says = "";
  // A link reads as its own words, with no address in the middle of the sentence.
  const plain = first.replace(/\[([^\]]+)\]\([^)\s]*\)/g, "$1").replace(/[*_`]/g, "");
  for (const each of plain.split(/(?<=[.!?])\s+/)) {
    if (says && says.length + each.length > most) break;
    says = says ? `${says} ${each}` : each;
  }
  return says;
}
