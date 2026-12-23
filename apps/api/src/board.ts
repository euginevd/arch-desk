import { agentWords, type Part, PARTS, type Task } from "@arch-desk/schemas";
import type { ReviewStatus } from "./designs.ts";

// Where a design's card sits, who has it now and whether it's stuck (docs/experience.md 2.2). All
// of it is worked out from what's saved, so nobody can move a card by hand.

export const COLUMNS = ["intake", "architecture", "testing", "signed"] as const;
export type Column = (typeof COLUMNS)[number];

export type Turn = "agents" | "project-team" | "named-architect" | "rules-owner" | "nobody";

/**
 * Where a version of a design stands, in the words every page, export and answer uses. "findings" is
 * the project team's turn: the AI review has finished, and it raised things they haven't answered.
 */
export const STATUS = {
  incomplete: "Information needed",
  waiting: "Waiting for standards",
  queued: "AI review queued",
  reviewing: "AI review in progress",
  stopped: "Review interrupted",
  findings: "Findings to address",
  decision: "Awaiting decision",
  changes: "Changes requested",
  signed: "Approved",
<<<<<<< HEAD
  rejected: "Rejected",
=======
>>>>>>> origin/main
} as const;
export type StatusKey = keyof typeof STATUS;
export interface Status {
  key: StatusKey;
  says: string;
}

/**
 * `toAnswer` is how many open findings the team hasn't said it fixed. `withConditions` is what a signed
 * record says.
 */
export function statusOf(
  missing: readonly Part[],
  review: ReviewStatus | undefined,
  toAnswer: number,
  withConditions = false,
): Status {
  const key = ((): StatusKey => {
    switch (review) {
      case undefined:
        return missing.length ? "incomplete" : "waiting";
      case "running":
        return "reviewing";
      case "drafted":
        return toAnswer ? "findings" : "decision";
      case "sent-back":
        return "changes";
      default:
        return review;
    }
  })();
  return {
    key,
    says: key === "signed" && withConditions ? "Approved with conditions" : STATUS[key],
  };
}

export interface Place {
  status: Status;
  column: Column;
  /** Who has it now, and in words. `agents` is who's working, by name, when it's their turn. */
  who: { turn: Turn; agents: string[]; says: string };
  /** When it came into this column, or back to the project team. */
  since: string;
  /** Whole days since then. */
  days: number;
  /** Why it isn't moving, or null. "slow" means more than two days in one place. */
  stuck: { kind: "intake" | "stopped" | "slow"; reason: string } | null;
  /** Working days left for a named architect to answer. Below zero once it's late. null when it isn't with one. */
  answerIn: number | null;
  /** The day that answer is due, as 2026-12-30. */
  dueOn: string | null;
}

/** What a place is worked out from. */
export interface PlaceFacts {
  missing: readonly Part[];
  submittedAt: string;
  /** The named architect who looks after the team, when there is one. */
  architect?: string | null;
  review: {
    status: ReviewStatus;
    startedAt: string;
    decidedAt: string | null;
    tasks: readonly Pick<Task, "agent" | "status" | "step" | "attempts" | "problem">[];
    gaps: readonly string[];
  } | null;
  /** Open findings the project team hasn't said it fixed. */
  toAnswer?: number;
  /** It was signed with conditions. */
  withConditions?: boolean;
}

const DAY_MS = 86_400_000;
/** A card turns amber after this long in one place. */
const SLOW_MS = 2 * DAY_MS;
/** A named architect answers within this many working days of the draft. */
export const ANSWER_DAYS = 5;

/** The date in Sydney, where the desk works, as midnight UTC. */
const dateOf = (time: number) =>
  Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(time));
/** Monday to Friday, after `from` and up to `to`. Public holidays count, as nobody keeps a list of them. */
function workingDays(from: number, to: number): number {
  let days = 0;
  for (let at = from + DAY_MS; at <= to; at += DAY_MS) {
    const day = new Date(at).getUTCDay();
    if (day !== 0 && day !== 6) days++;
  }
  return days;
}
/** The day that's this many working days after `from`, as 2026-12-30. */
function workingDayAfter(from: number, count: number): string {
  let at = from;
  for (let left = count; left > 0;) {
    at += DAY_MS;
    const day = new Date(at).getUTCDay();
    if (day !== 0 && day !== 6) left--;
  }
  return new Date(at).toISOString().slice(0, 10);
}

/** "security-architect@1.0.0" as an agent's name. */
export const agentName = (ref: string) => ref.split("@")[0] ?? ref;
/** An agent as people say it, such as "Security reviewer". */
export const agentLabel = (ref: string) => {
  const words = agentWords(ref);
  return words.charAt(0).toUpperCase() + words.slice(1);
};
export const inWords = (items: readonly string[]) =>
  new Intl.ListFormat("en-AU").format([...items]);

/** "Add a diagram", as the card and Home say it. */
export const toAdd = (missing: readonly Part[]) =>
  `Add ${inWords(
    PARTS.filter((part) => missing.includes(part)).map((part) =>
      part === "data" ? "what data it handles" : part === "systems" ? "its systems" : `a ${part}`,
    ),
  )}`;

const TIMES = ["", "one attempt", "two attempts"];
/**
 * Why a review was interrupted: "Solution reviewer timed out after two attempts". It's about the
 * agents, and says nothing about the design.
 */
function whyInterrupted({ tasks, gaps }: NonNullable<PlaceFacts["review"]>): string {
  const failed = tasks.find((task) => task.status === "failed");
  if (!failed) return gaps.join(" ") || "The review stopped before it was finished.";
  const who = agentLabel(failed.agent);
  const after = TIMES[failed.attempts] ? ` after ${TIMES[failed.attempts] ?? ""}` : "";
  const { problem } = failed;
  return /no answer in time|timed out/i.test(problem ?? "")
    ? `${who} timed out${after}`
    : `${who} failed${after}${problem ? `. ${problem}` : ""}`;
}

function at(facts: PlaceFacts): Omit<Place, "status" | "days" | "answerIn" | "dueOn"> {
  const { missing, review, submittedAt, toAnswer = 0 } = facts;
  const architect = facts.architect ?? "a named architect";
  const turn = (who: Turn, says: string, agents: string[] = []) => ({ turn: who, agents, says });
  if (!review) {
    return missing.length
      ? {
          column: "intake",
          who: turn("project-team", "Waiting on the project team."),
          since: submittedAt,
          stuck: { kind: "intake", reason: `Intake sent it back. ${toAdd(missing)}.` },
        }
      : {
          column: "intake",
          who: turn("rules-owner", "Waiting for rules to be published."),
          since: submittedAt,
          stuck: null,
        };
  }
  const inReview = { column: "architecture" as const, since: review.startedAt, stuck: null };
  const since = review.decidedAt ?? review.startedAt;
  switch (review.status) {
    case "sent-back":
      return {
        column: "intake",
        who: turn("project-team", "Changes requested. Waiting for a revised design."),
        since,
        stuck: null,
      };
    case "signed":
      return { column: "signed", who: turn("nobody", "Signed."), since, stuck: null };
    case "rejected":
      return { column: "signed", who: turn("nobody", "Rejected."), since, stuck: null };
    case "drafted":
      return {
        ...inReview,
        who: turn(
          "named-architect",
          toAnswer
            ? `The project team has ${String(toAnswer)} finding${toAnswer === 1 ? "" : "s"} to address before ${architect} decides.`
            : `Waiting for ${architect} to decide.`,
        ),
      };
    case "stopped":
      return {
        ...inReview,
        who: turn(
          "named-architect",
          `The review stopped. ${facts.architect ?? "A named architect"} can carry it on.`,
        ),
        stuck: {
          kind: "stopped",
          reason: whyInterrupted(review),
        },
      };
    default: {
      const agents = [
        ...new Set(
          review.tasks.filter((task) => task.status === "running").map((t) => agentName(t.agent)),
        ),
      ];
      const names = agents.map((name) => name.replace("-architect", ""));
      const says = agents.length
        ? `The ${inWords(names)} ${agents.length > 1 ? "reviewers are" : "reviewer is"} working on it.`
        : "Waiting for the AI reviewers to start.";
      return { ...inReview, who: turn("agents", says, agents) };
    }
  }
}

/** Where a design is now. */
export function placeOf(facts: PlaceFacts, now = Date.now()): Place {
  const place = at(facts);
  const here = Math.max(0, now - Date.parse(place.since));
  const days = Math.floor(here / DAY_MS);
  // A signed design has nowhere to be until its system is built, so it's never slow.
  const slow = place.column !== "signed" && here > SLOW_MS;
  const answering = facts.review?.status === "drafted" ? dateOf(Date.parse(place.since)) : null;
  return {
    ...place,
    status: statusOf(
      facts.missing,
      facts.review?.status,
      facts.toAnswer ?? 0,
      facts.withConditions,
    ),
    days,
    answerIn: answering === null ? null : ANSWER_DAYS - workingDays(answering, dateOf(now)),
    dueOn: answering === null ? null : workingDayAfter(answering, ANSWER_DAYS),
    stuck:
      place.stuck ??
      (slow ? { kind: "slow", reason: `It's been here for ${String(days)} days.` } : null),
  };
}
