import type { ReactNode } from "react";
import { classes } from "./classes";

export type Tone = "neutral" | "good" | "info" | "warn" | "bad" | "accent";

interface BadgeProps {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}

/** A small tinted label. The words carry the meaning, never the colour alone. */
export function Badge({ tone = "neutral", title, children }: BadgeProps) {
  return (
    <span className={classes("badge", tone !== "neutral" && `badge-${tone}`)} title={title}>
      {children}
    </span>
  );
}

export type Level = "high" | "medium" | "low";

const LEVEL: Record<Level, { tone: Tone; label: string }> = {
  high: { tone: "bad", label: "High" },
  medium: { tone: "warn", label: "Medium" },
  low: { tone: "good", label: "Low" },
};

/** How serious a finding is. */
export function LevelBadge({ level }: { level: Level }) {
  return <Badge tone={LEVEL[level].tone}>{LEVEL[level].label}</Badge>;
}

const STATUS = {
  // A finding
  open: { tone: "warn", label: "Open" },
  fixed: { tone: "good", label: "Fixed" },
  accepted: { tone: "info", label: "Accepted" },
  // A decision
  draft: { tone: "warn", label: "Draft" },
  signed: { tone: "good", label: "Signed" },
  superseded: { tone: "neutral", label: "Superseded" },
  // A go-live result
  go: { tone: "good", label: "Go" },
  "go-with-conditions": { tone: "warn", label: "Go with conditions" },
  "no-go": { tone: "bad", label: "No-go" },
  // A test, with "fixed" above
  held: { tone: "good", label: "Held" },
  broke: { tone: "bad", label: "Broke" },
  blocked: { tone: "neutral", label: "Blocked" },
  // Work in progress
  waiting: { tone: "neutral", label: "Waiting" },
  working: { tone: "info", label: "Working" },
  done: { tone: "good", label: "Done" },
  stopped: { tone: "neutral", label: "Stopped" },
  failed: { tone: "bad", label: "Failed" },
} as const satisfies Record<string, { tone: Tone; label: string }>;

export type Status = keyof typeof STATUS;

interface StatusBadgeProps {
  status: Status;
  title?: string;
  /** Other words for the same state, such as "To triage" for open. */
  children?: ReactNode;
}

/** Where something is up to, in one of the app's own words. */
export function StatusBadge({ status, title, children }: StatusBadgeProps) {
  return (
    <Badge tone={STATUS[status].tone} title={title}>
      {children ?? STATUS[status].label}
    </Badge>
  );
}
