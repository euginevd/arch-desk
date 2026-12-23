import type { Tone } from "@arch-desk/ui";
import type { EndingException, Home, TeamTask } from "../../api";
import { designRow, type Work } from "../../components/WorkRows";
import { count } from "../../design-words";
import { href } from "../../route";
import { ago, day } from "../../when";

// Everything on Home that waits on this person, for each role they have, as rows.

const waited = (days: number) => (days ? `${count(days, "day")} ago` : "Today");

const TASK: Record<TeamTask["kind"], { tone: Tone; says: string }> = {
  "add-parts": { tone: "bad", says: "Stuck" },
  "sent-back": { tone: "warn", says: "Sent back" },
  "open-findings": { tone: "warn", says: "Answer" },
  "fix-asked": { tone: "warn", says: "Fix" },
};

const taskRow = (task: TeamTask): Work => ({
  key: `${task.kind} ${task.design.id} ${task.title}`,
  href: href("designs", task.design.id),
  id: task.design.id,
  title: task.title,
  sub: task.design.name,
  why: task.detail,
  by: `${task.from}, ${waited(task.days).toLowerCase()}`,
  agent: task.from === "Intake check" || task.from === "Chief architect",
  badge:
    task.kind === "add-parts" && task.days
      ? { tone: "bad", says: `Stuck ${count(task.days, "day")}` }
      : TASK[task.kind],
});

function exceptionRow(each: EndingException): Work {
  const ended = each.state === "ended";
  return {
    key: each.id,
    href: href("decisions"),
    id: each.id,
    title: ended ? "An exception has ended" : "An exception is about to end",
    sub: `${each.title}, ${each.designName}`,
    why: each.fixAsked ? `${each.fixAsked.by} asked for the fix` : "Extend it, or ask for the fix",
    by: `Allowed until ${day(each.endsOn)}`,
    badge: ended
      ? { tone: "bad", says: "Ended" }
      : { tone: "warn", says: each.daysLeft ? count(each.daysLeft, "day") : "Ends today" },
  };
}

type Version = NonNullable<Home["rulesOwner"]>["waiting"][number];
function versionRow(each: Version): Work {
  const broken = each.status === "broken";
  return {
    key: `rules ${String(each.number)}`,
    href: href("standards"),
    id: `v${String(each.number)}`,
    title: broken ? "A new version has problems" : "A new version of the rules is ready",
    sub: `${count(each.ruleCount, "rule")} from ${each.repo}`,
    why: broken ? "Fix the files in Git, then sync again" : "Check what changed, then publish it",
    by: `Loaded by ${each.loadedBy}, ${ago(each.loadedAt).toLowerCase()}`,
    badge: broken
      ? { tone: "bad", says: count(each.problems.length, "problem") }
      : { tone: "warn", says: "Check" },
  };
}

export const waitingRows = ({ namedArchitect, projectTeam, rulesOwner }: Home): Work[] => [
  ...(namedArchitect?.toSign.map((each) => designRow(each, true)) ?? []),
  ...(namedArchitect?.exceptions.map(exceptionRow) ?? []),
  ...(projectTeam?.waiting.map(taskRow) ?? []),
  ...(rulesOwner?.waiting.map(versionRow) ?? []),
];

const RESULT = {
  approve: { tone: "good", says: "Approved" },
  "approve-with-conditions": { tone: "warn", says: "Conditions" },
  "send-back": { tone: "bad", says: "Sent back" },
} as const satisfies Record<string, { tone: Tone; says: string }>;

type Signed = NonNullable<Home["riskAudit"]>["newlySigned"][number];
export const signedRow = (each: Signed): Work => ({
  key: each.id,
  href: href("decisions", each.id),
  id: each.id,
  title: each.design.name,
  sub: `Design decision, ${each.projectTeam}`,
  why: `Signed by ${each.signedBy}`,
  by: day(each.signedAt),
  badge: RESULT[each.result],
});
