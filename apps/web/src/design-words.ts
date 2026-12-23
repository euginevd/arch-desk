import type { Tone } from "@arch-desk/ui";
import type { DesignSummary, TeamTask } from "./api";

// What a design's card and its row say about where it is.

const list = new Intl.ListFormat("en-AU");
export const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

const PART: Record<DesignSummary["missing"][number], string> = {
  summary: "a summary",
  diagram: "a diagram",
  data: "what data it handles",
  systems: "its systems",
};

/** Agents are at work on it, so it can change by itself. */
export const isMoving = (design: DesignSummary) =>
  design.review?.status === "queued" || design.review?.status === "running";

/** What a design needs from the person's team, short enough for a row: "2 findings to answer". */
export function needs(task: TeamTask, design: DesignSummary): string {
  switch (task.kind) {
    case "open-findings":
      return task.title === "Answer the open finding"
        ? "1 finding to answer"
        : `${count(design.openFindings, "finding")} to answer`;
    case "sent-back":
      return "Sent back for a new version";
    default:
      return task.title;
  }
}

export interface Standing {
  /** What's happening, and whose turn it is. */
  why: string;
  by: string;
  /** The stage it's at, from 0. The strip fills up to it. */
  stage: number;
  stageSays: string;
  stopped?: boolean;
  badge: { tone: Tone; says: string };
}

/** `signs` is true for someone who can sign it. */
export function standing(design: DesignSummary, signs: boolean): Standing {
  const { review, missing, days, openFindings } = design;
  const stuck = days ? `Stuck ${count(days, "day")}` : "Stuck";
  const architect = design.team.architect;
  const open = openFindings ? `, ${count(openFindings, "open finding")}` : "";
  switch (review?.status) {
    case undefined:
      return missing.length
        ? {
            why: `Missing ${list.format(missing.map((part) => PART[part]))}`,
            by: "Intake check",
            stage: 0,
            stageSays: "Stopped at intake",
            stopped: true,
            badge: { tone: "bad", says: stuck },
          }
        : {
            why: "Waiting for rules to be published",
            by: "Rules owner",
            stage: 0,
            stageSays: "At intake",
            badge: { tone: "neutral", says: "Waiting" },
          };
    case "queued":
      return {
        why: "Next in line for the AI reviewers",
        by: "Architecture Team",
        stage: 1,
        stageSays: "Waiting to start",
        badge: { tone: "info", says: "In line" },
      };
    case "running":
      return {
        why: "The AI reviewers are on it now",
        by: `Architecture Team${open}`,
        stage: 1,
        stageSays: "AI review under way",
        badge: { tone: "info", says: "Live" },
      };
    case "stopped":
      return {
        why: "The review stopped",
        by: `${architect ?? "A named architect"} can carry it on`,
        stage: 1,
        stageSays: "Stopped part way",
        stopped: true,
        badge: { tone: "bad", says: stuck },
      };
    case "drafted":
      return {
        why: signs
          ? "Decision ready for you"
          : architect
            ? `With ${architect} for sign-off`
            : "Waiting to be signed",
        by: `Chief reviewer${open}`,
        stage: 2,
        stageSays: "AI review done",
        badge: { tone: "warn", says: signs ? "Sign" : "To sign" },
      };
    case "sent-back":
      return {
        why: "Sent back for a new version",
        by: `Named architect${open}`,
        stage: 0,
        stageSays: "Back with the project team",
        badge: { tone: "warn", says: "Sent back" },
      };
    case "signed":
      return {
        why: "The design is signed",
        by: "Named architect",
        stage: 3,
        stageSays: "Design signed",
        badge: { tone: "good", says: "Signed" },
      };
  }
}
