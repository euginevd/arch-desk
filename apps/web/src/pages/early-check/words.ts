import type { Tone } from "@arch-desk/ui";
import type { Stage } from "../../design-words";
import type {
  Me,
  PastRequest,
  RequestCosts,
  RequestKind,
  RequestResult,
  WorkRequest,
  WorkRequestSummary,
} from "../../api";

/** They can check a request, back one or read them all, while the feature is on. */
export const seesRequests = (me: Me) =>
  me.features.includes("requests") && me.can.includes("requests.read");

/** Requests is all they can do in the Requester portal, so it's their Home there. */
export const onlyRequests = (me: Me) =>
  seesRequests(me) &&
  !(me.can.includes("designs.submit") && me.features.includes("architecture-team"));

export const RESULTS: Record<RequestResult, { says: string; means: string; tone: Tone }> = {
  "go-ahead": { says: "Go ahead", means: "On to a business case", tone: "good" },
  "use-existing": {
    says: "Use what we have",
    means: "We already have it",
    tone: "info",
  },
  "not-now": { says: "Not now", means: "It stops here", tone: "neutral" },
};
export const stateOf = ({
  status,
  result,
  sponsor,
  waits,
  asks,
}: WorkRequestSummary): { says: string; tone: Tone } => {
  if (result) return RESULTS[result];
  if (asks) {
    return asks === "you"
      ? { says: "Question for you", tone: "warn" }
      : { says: "Waiting for an answer", tone: "info" };
  }
  switch (status) {
    case "open":
      return { says: "Not sent yet", tone: "neutral" };
    case "reused":
      return { says: "Using what we have", tone: "info" };
    case "joined":
      return { says: "Joined another", tone: "info" };
    case "withdrawn":
      return { says: "Withdrawn", tone: "neutral" };
    default:
      // Amber is only for what this person has to do.
      return waits
        ? { says: "Waiting for you", tone: "warn" }
        : { says: `With ${sponsor ?? "the sponsor"}`, tone: "info" };
  }
};

/** How an earlier request went. */
export const OUTCOMES: Record<PastRequest["outcome"], { says: string; tone: Tone }> = {
  ...RESULTS,
  reused: { says: "Used what we have", tone: "info" },
  waiting: { says: "With a sponsor", tone: "info" },
};
export const SIZES = { small: "Small", medium: "Medium", large: "Large" } as const;

/** Every phase a request goes through, from the idea to switching it off (docs/journey). */
const PHASES = [
  ...["Initiate", "Business case", "Mobilise", "Design"],
  ...["Build and test", "Transition", "Operate", "Retire"],
];

/**
 * Where a request is across the phases, or null once it's closed. Only Initiate is built, so that's
 * the only one that can be under way or done.
 */
export function phasesOf({ status, result }: WorkRequestSummary): Stage[] | null {
  const backed = result === "go-ahead";
  if (!backed && status !== "open" && status !== "sent") return null;
  return PHASES.map((name, at) => ({
    name,
    state: at > 0 ? "next" : backed ? "done" : "now",
  }));
}

/** What happens next, in a few words. */
export const nextOf = ({
  status,
  result,
  own,
  sponsor,
  waits,
  asks,
}: WorkRequestSummary): string => {
  if (result === "go-ahead") return "Ready for a business case";
  if (result || status === "reused" || status === "withdrawn") return "Closed";
  if (status === "joined") return "Follow the one you joined";
  if (asks === "you") return `Answer ${sponsor ?? "the sponsor"}`;
  if (status === "open") return own ? "Finish it and pick a sponsor" : "Not sent yet";
  return waits ? "Back it, or don't" : `Waiting on ${sponsor ?? "the sponsor"}`;
};

const count = (n: number) => n.toLocaleString("en-AU");
const one = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;
/** What the problem costs, with the sum behind it. */
export function costWords(costs: RequestCosts): { says: string; sum: string } {
  const { times, per, minutes, hourly, hoursAYear, people, dollarsAYear } = costs;
  const about =
    people >= 1
      ? `, or about ${one(Math.round(people), "full-time person").replace("persons", "people")}`
      : "";
  return {
    says:
      dollarsAYear === null
        ? `About ${one(hoursAYear, "hour")} a year${about}`
        : `About $${count(dollarsAYear)} a year, in ${one(hoursAYear, "hour")} of work${about}`,
    sum: `${count(times)} a ${per}, ${one(minutes, "minute")} each${hourly === null ? "" : `, at $${count(hourly)} an hour`}.${per === "day" ? " Counts 250 working days a year." : ""}${about ? " A full-time person works about 1,700 hours." : ""}`,
  };
}

/** What it can be. */
export const KINDS: Record<RequestKind, { says: string }> = {
  new: { says: "Something new" },
  upgrade: { says: "An upgrade" },
  tool: { says: "A tool to buy" },
  service: { says: "A business service" },
  replacement: { says: "A replacement" },
  retire: { says: "A system to retire" },
};

/** Every question. Each answer is a pick, so there's nothing to fill in. */
const QUESTIONS = {
  cost: {
    key: "cost",
    ask: "Roughly what would it cost?",
    choices: [
      ["under-50k", "Under $50,000"],
      ["50k-500k", "$50,000 to $500,000"],
      ["over-500k", "More than $500,000"],
      ["unknown", "I don't know yet"],
    ],
  },
  data: {
    key: "data",
    ask: "What information would it touch?",
    choices: [
      ["none", "Nothing private"],
      ["internal", "Internal documents"],
      ["personal", "People's details"],
      ["sensitive", "Health or money details"],
      ["unknown", "I don't know yet"],
    ],
  },
  reliedOnBy: {
    key: "reliedOnBy",
    ask: "Who would rely on it?",
    choices: [
      ["team", "My team"],
      ["organisation", "Staff in many teams"],
      ["customers", "Customers"],
      ["unknown", "I don't know yet"],
    ],
  },
  change: {
    key: "change",
    ask: "What's being changed?",
    choices: [
      ["version", "It's a newer version of the same thing"],
      ["features", "It would do something new"],
      ["data", "It would hold or share more information"],
      ["place", "It would run somewhere else"],
      ["unknown", "I don't know yet"],
    ],
  },
  vendor: {
    key: "vendor",
    ask: "Do we already buy from this vendor?",
    choices: [
      ["known", "Yes, we do"],
      ["new", "No, they'd be new"],
      ["unknown", "Nobody's picked yet"],
    ],
  },
} as const;

/** The three each kind is asked. The server has the same list (apps/api/src/early-check.ts). */
const USUAL = [QUESTIONS.cost, QUESTIONS.data, QUESTIONS.reliedOnBy];
type Question = {
  [K in keyof typeof QUESTIONS]: Omit<(typeof QUESTIONS)[K], "ask"> & { ask: string };
}[keyof typeof QUESTIONS];
const ASKS: Record<RequestKind, readonly Question[]> = {
  new: USUAL,
  upgrade: [QUESTIONS.cost, QUESTIONS.change, QUESTIONS.reliedOnBy],
  tool: [QUESTIONS.cost, QUESTIONS.data, QUESTIONS.vendor],
  service: USUAL,
  replacement: USUAL,
  // The same three, about something that's already there.
  retire: [
    { ...QUESTIONS.cost, ask: "Roughly what would it cost to retire?" },
    { ...QUESTIONS.data, ask: "What information does it hold?" },
    { ...QUESTIONS.reliedOnBy, ask: "Who relies on it now?" },
  ],
};
export const questionsFor = ({ kind }: WorkRequestSummary) => ASKS[kind];

/** What was asked and answered, in words. */
export const answered = (request: WorkRequest) =>
  questionsFor(request).flatMap(({ key, ask, choices }) => {
    const says = choices.find(([id]) => id === request.answers[key])?.[1];
    return says ? [{ key, ask, says }] : [];
  });
