import { Badge } from "@arch-desk/ui";
import type { DesignResult, Exception, RecordStatus } from "../../api";

export const STATUS: Record<RecordStatus, string> = {
  draft: "Draft",
  "sent-back": "Sent back",
  signed: "Signed",
  superseded: "Superseded",
};

const RESULT = {
  approve: { tone: "good", label: "Approve" },
  "approve-with-conditions": { tone: "warn", label: "Approve with conditions" },
  "send-back": { tone: "bad", label: "Send back" },
} as const;

/** The result. An old record's is grey, because it isn't in force. */
export function ResultBadge({ result, old = false }: { result: DesignResult; old?: boolean }) {
  return <Badge tone={old ? "neutral" : RESULT[result].tone}>{RESULT[result].label}</Badge>;
}

export const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

/** Less than this many days left is worth a warning colour. */
const SOON = 15;

export function DaysLeft({ exception: { state, daysLeft } }: { exception: Exception }) {
  if (state === "closed") return <Badge>Closed</Badge>;
  if (daysLeft < 0) return <Badge tone="bad">Ended {count(-daysLeft, "day")} ago</Badge>;
  return (
    <Badge tone={daysLeft < SOON ? "warn" : "neutral"}>
      {daysLeft === 0 ? "Ends today" : `${count(daysLeft, "day")} left`}
    </Badge>
  );
}
