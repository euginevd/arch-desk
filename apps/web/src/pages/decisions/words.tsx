import { Badge, type Tone } from "@arch-desk/ui";
import type { DesignResult, Exception, RecordStatus } from "../../api";

/** Where a record is in its life. What was decided is its outcome, which is kept apart. */
export const STATUS: Record<RecordStatus, string> = {
  draft: "Awaiting signature",
  "sent-back": "Closed",
  signed: "Signed",
  superseded: "Superseded",
  // Rejecting is signed like any other decision. That it was rejected is its outcome.
  rejected: "Signed",
};

export const RESULT = {
  approve: { tone: "good", label: "Approved" },
  "approve-with-conditions": { tone: "warn", label: "Approved with conditions" },
  "send-back": { tone: "warn", label: "Changes requested" },
  reject: { tone: "bad", label: "Rejected" },
} as const;

/** The outcome. An old record's is grey, because it isn't in force. */
export function ResultBadge({ result, old = false }: { result: DesignResult; old?: boolean }) {
  return <Badge tone={old ? "neutral" : RESULT[result].tone}>{RESULT[result].label}</Badge>;
}

export const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

/** Less than this many days left is worth a warning colour. */
const SOON = 15;

type Lasts = Pick<Exception, "state" | "daysLeft">;

export function daysLeft({ state, daysLeft: left }: Lasts): { tone: Tone; says: string } {
  if (state === "closed") return { tone: "neutral", says: "Closed" };
  if (left < 0) return { tone: "bad", says: `Expired ${count(-left, "day")} ago` };
  return {
    tone: left < SOON ? "warn" : "neutral",
    says: left === 0 ? "Expires today" : `${count(left, "day")} left`,
  };
}

export function DaysLeft({ exception }: { exception: Lasts }) {
  const { tone, says } = daysLeft(exception);
  return <Badge tone={tone}>{says}</Badge>;
}
