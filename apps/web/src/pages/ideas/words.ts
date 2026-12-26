import type { Tone } from "@arch-desk/ui";
import type { Idea, IdeaResult, IdeaSummary, Me } from "../../api";

/** They can check an idea, back one or read them all, while the feature is on. */
export const seesIdeas = (me: Me) => me.features.includes("ideas") && me.can.includes("ideas.read");

/** Ideas is all they can do in the Requester portal, so it's their Home there. */
export const onlyIdeas = (me: Me) =>
  seesIdeas(me) &&
  !(me.can.includes("designs.submit") && me.features.includes("architecture-team"));

export const RESULTS: Record<IdeaResult, { says: string; means: string; tone: Tone }> = {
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
}: IdeaSummary): { says: string; tone: Tone } => {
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

/** What happens next, in a few words. */
export const nextOf = ({ status, result, own, sponsor, waits }: IdeaSummary): string => {
  if (result === "go-ahead") return "Ready for a business case";
  if (result || status === "reused") return "Closed";
  if (status === "open") return own ? "Finish it and pick a sponsor" : "Not sent yet";
  return waits ? "Back it, or don't" : `Waiting on ${sponsor ?? "the sponsor"}`;
};

/** Three at most. Each answer is a pick, so there's nothing to fill in. */
export const QUESTIONS = [
  {
    key: "cost",
    ask: "Roughly what would it cost?",
    choices: [
      ["under-50k", "Under $50,000"],
      ["50k-500k", "$50,000 to $500,000"],
      ["over-500k", "More than $500,000"],
      ["unknown", "I don't know yet"],
    ],
  },
  {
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
  {
    key: "reliedOnBy",
    ask: "Who would rely on it?",
    choices: [
      ["team", "My team"],
      ["organisation", "Staff in many teams"],
      ["customers", "Customers"],
      ["unknown", "I don't know yet"],
    ],
  },
] as const;

/** What was asked and answered, in words. */
export const answered = ({ answers }: Idea) =>
  QUESTIONS.flatMap(({ key, ask, choices }) => {
    const says = choices.find(([id]) => id === answers[key])?.[1];
    return says ? [{ ask, says }] : [];
  });
