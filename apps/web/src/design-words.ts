import type { Tone } from "@arch-desk/ui";
import type { DesignSummary, DraftRow, TeamTask, Unread } from "./api";

// Where a design stands, and what it needs. The status and its words come from the server
// (board.ts), so a card, a row, the design's own page and an export can't say different things.

export const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

type Status = DesignSummary["status"];

/** Amber is only for when this person has to act. */
const TONE: Record<Status["key"], Tone> = {
  incomplete: "warn",
  waiting: "neutral",
  queued: "info",
  reviewing: "info",
  // The review failed, which says nothing about how risky the design is.
  stopped: "neutral",
  findings: "warn",
  decision: "info",
  changes: "warn",
  signed: "good",
<<<<<<< HEAD
  rejected: "bad",
=======
>>>>>>> origin/main
};
/** `decides` is true for someone who can decide it, so theirs says so. */
export const badgeOf = ({ key, says }: Status, decides = false): { tone: Tone; says: string } =>
  decides && (key === "decision" || key === "findings")
    ? { tone: "warn", says: "Awaiting your decision" }
    : { tone: TONE[key], says };

export interface Stage {
  name: string;
  state: "done" | "now" | "stopped" | "next";
}

/**
 * The stages a version goes through. One that's back with the project team has a stage of its own
 * after the AI review, so it keeps what's been done and nothing looks further along than it is.
 */
export function stagesOf({ key }: Pick<Status, "key">): Stage[] {
  const back = key === "findings" || key === "changes";
<<<<<<< HEAD
  const ended = key === "signed" || key === "rejected";
  const names = [
    ...["Submitted", "AI review"],
    ...(back ? ["Your response"] : []),
    ...["Human decision", key === "rejected" ? "Rejected" : "Signed"],
  ];
  const at = key === "incomplete" ? 0 : back || key === "decision" ? 2 : ended ? 4 : 1;
=======
  const names = [
    ...["Submitted", "AI review"],
    ...(back ? ["Your response"] : []),
    ...["Human decision", "Signed"],
  ];
  const at = key === "incomplete" ? 0 : back || key === "decision" ? 2 : key === "signed" ? 4 : 1;
>>>>>>> origin/main
  return names.map((name, i) => ({
    name,
    state:
      i < at
        ? "done"
        : i > at
          ? "next"
          : key === "stopped" || key === "incomplete"
            ? "stopped"
            : "now",
  }));
}

/** Agents are at work on it, so it can change by itself. */
export const isMoving = (design: DesignSummary) =>
  design.review?.status === "queued" || design.review?.status === "running";

/** What a design needs from the person's team, on one line. */
export const needs = (task: TeamTask, { toAnswer }: Pick<DesignSummary, "toAnswer">): string =>
  task.kind === "open-findings"
    ? `${count(toAnswer, "finding")} require${toAnswer === 1 ? "s" : ""} your response`
    : task.title;
/** The line under it. */
export const howTo = (task: TeamTask, { toAnswer }: Pick<DesignSummary, "toAnswer">): string =>
  task.kind === "open-findings"
    ? `Address ${toAnswer === 1 ? "it" : "them"}, or request an exception.`
    : task.detail;

/** What's left to do on a draft. */
export const draftNeeds = ({ toResolve, left }: DraftRow): string =>
  toResolve
    ? `${count(toResolve, "finding")} to address`
    : left
      ? `${count(left, "section")} remaining`
      : "Ready to submit";

/** "D-0023 · Version 2" */
export const refOf = ({ id, version }: Pick<DesignSummary, "id" | "version">) =>
  `${id} · Version ${String(version)}`;

export interface NeedsYou {
  design: DesignSummary;
  tasks: TeamTask[];
  messages: Unread[];
}

/**
 * The designs that need this person: something to do, or a message they haven't read. Home, the
 * menu's number and the Designs page all count these. The most serious come first, then the oldest.
 */
export function needingYou(
  team: { waiting: readonly TeamTask[]; designs: readonly DesignSummary[] } | null | undefined,
  unread: readonly Unread[],
): NeedsYou[] {
  const all = (team?.designs ?? []).map((design) => ({
    design,
    tasks: team?.waiting.filter((each) => each.design.id === design.id) ?? [],
    messages: unread.filter((each) => each.design.id === design.id),
  }));
  return all
    .filter(({ tasks, messages }) => tasks.length + messages.length > 0)
    .sort(
      (a, b) =>
        Number(b.tasks.length > 0) - Number(a.tasks.length > 0) ||
        b.design.serious.high - a.design.serious.high ||
        b.design.serious.medium - a.design.serious.medium ||
        a.design.since.localeCompare(b.design.since),
    );
}
