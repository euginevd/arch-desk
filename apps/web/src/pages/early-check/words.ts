import type { Tone } from "@arch-desk/ui";
import type {
  Me,
  PastRequest,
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
  "go-ahead": { says: "Go ahead", means: "It goes on to a business case", tone: "good" },
  "use-existing": {
    says: "Use what we have",
    means: "Something here already does the job",
    tone: "info",
  },
  "not-now": { says: "Not now", means: "It stops here, with your reason", tone: "warn" },
};
export const stateOf = ({
  status,
  result,
  sponsor,
  waits,
}: WorkRequestSummary): { says: string; tone: Tone } => {
  if (result) return RESULTS[result];
  switch (status) {
    case "open":
      return { says: "Not sent yet", tone: "neutral" };
    case "reused":
      return { says: "Using what we have", tone: "info" };
    default:
      return { says: waits ? "Waiting for you" : `With ${sponsor ?? "the sponsor"}`, tone: "warn" };
  }
};

/** How an earlier request went. */
export const OUTCOMES: Record<PastRequest["outcome"], { says: string; tone: Tone }> = {
  ...RESULTS,
  reused: { says: "Used what we have", tone: "info" },
  waiting: { says: "With a sponsor", tone: "warn" },
};
export const SIZES = { small: "Small", medium: "Medium", large: "Large" } as const;

/** What happens next, in a few words. */
export const nextOf = ({ status, result, own, sponsor, waits }: WorkRequestSummary): string => {
  if (result === "go-ahead") return "Ready for a business case";
  if (result || status === "reused") return "Closed";
  if (status === "open") return own ? "Finish it and pick a sponsor" : "Not sent yet";
  return waits ? "Back it, or don't" : `Waiting on ${sponsor ?? "the sponsor"}`;
};

/** What it could be, and an example of each to try. */
export const KINDS: Record<RequestKind, { says: string; example: string }> = {
  new: {
    says: "Something new",
    example:
      "AI agents that gather the evidence for each anti-money laundering (AML) alert, so an analyst can decide it faster",
  },
  upgrade: {
    says: "An upgrade",
    example: "Move the case system to its newest version before support for ours ends",
  },
  tool: {
    says: "A tool to buy",
    example:
      "A cloud-native application protection platform (CNAPP) that finds weak settings across our cloud accounts",
  },
  service: {
    says: "A business service",
    example: "Let customers freeze a lost card themselves, at any hour",
  },
  replacement: {
    says: "A replacement",
    example: "Replace the reporting warehouse before its support ends",
  },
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
const ASKS: Record<RequestKind, readonly (typeof QUESTIONS)[keyof typeof QUESTIONS][]> = {
  new: USUAL,
  upgrade: [QUESTIONS.cost, QUESTIONS.change, QUESTIONS.reliedOnBy],
  tool: [QUESTIONS.cost, QUESTIONS.data, QUESTIONS.vendor],
  service: USUAL,
  replacement: USUAL,
};
export const questionsFor = ({ kind }: WorkRequestSummary) => ASKS[kind];

/** What was asked and answered, in words. */
export const answered = (request: WorkRequest) =>
  questionsFor(request).flatMap(({ key, ask, choices }) => {
    const says = choices.find(([id]) => id === request.answers[key])?.[1];
    return says ? [{ ask, says }] : [];
  });
