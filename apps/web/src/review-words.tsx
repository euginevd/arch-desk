import { Badge, type Tone } from "@arch-desk/ui";
import type { DesignResult, DesignSummary } from "./api";
import { count } from "./design-words";
import "./review-words.css";

// How a named architect's pages say what's at stake in a design, and how long there is.

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** "two conditions", or only "two". Ten or more is a figure. */
export const inWords = (n: number, noun?: string) =>
  `${NUMBERS[n] ?? String(n)}${noun ? ` ${noun}${n === 1 ? "" : "s"}` : ""}`;
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** As serious as the worst finding that's still open. */
export function riskOf({ serious }: Pick<DesignSummary, "serious">): { tone: Tone; says: string } {
  if (serious.high) return { tone: "bad", says: "High risk" };
  if (serious.medium) return { tone: "warn", says: "Medium risk" };
  return { tone: "good", says: "Low risk" };
}

/** The suggested decision, as the question it asks. */
export function question(name: string, result: DesignResult, conditions: number): string {
  if (result === "send-back") return `Should ${name} go back to the team?`;
  if (!conditions) return `Is ${name} ready to sign?`;
  return `Can ${name} go ahead with ${inWords(conditions, "condition")}?`;
}

const ALLOWED = 5;

/** How long is left to answer, as words and as a bar. */
export function TimeLeft({ days }: { days: number | null }) {
  if (days === null) return null;
  const says =
    days < 0
      ? `${count(-days, "day")} late`
      : days === 0
        ? "Due today"
        : `${count(days, "day")} left`;
  return (
    <span className={days <= 1 ? "time-left late" : "time-left"} title="Working days">
      <span className="time-bar" aria-hidden="true">
        {Array.from({ length: ALLOWED }, (_, i) => (
          <i key={i} className={i < ALLOWED - Math.max(days, 0) ? "gone" : undefined} />
        ))}
      </span>
      {says}
    </span>
  );
}

export function RiskBadge({ design }: { design: Pick<DesignSummary, "serious"> }) {
  const { tone, says } = riskOf(design);
  return <Badge tone={tone}>{says}</Badge>;
}
