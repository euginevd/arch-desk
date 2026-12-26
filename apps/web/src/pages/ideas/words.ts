import type { Tone } from "@arch-desk/ui";
import type { Idea, IdeaResult, IdeaSummary, Me } from "../../api";

/** They can check an idea, or answer one, while the feature is on. */
export const seesIdeas = (me: Me) =>
  me.features.includes("early-check") && me.can.includes("ideas.read");

export const RESULTS: Record<IdeaResult, { says: string; tone: Tone }> = {
  "go-ahead": { says: "Go ahead", tone: "good" },
  "use-existing": { says: "Use what we have", tone: "info" },
  "not-now": { says: "Not now", tone: "warn" },
};
export const stateOf = ({ status, result }: IdeaSummary): { says: string; tone: Tone } => {
  if (result) return RESULTS[result];
  switch (status) {
    case "open":
      return { says: "Not sent yet", tone: "neutral" };
    case "reused":
      return { says: "Using what we have", tone: "info" };
    default:
      return { says: "With an architect", tone: "warn" };
  }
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

/** The page in plain lines, to send on to a sponsor or start a design with. */
export function asText(idea: Idea): string {
  const { reuse, rules, path } = idea.page;
  return [
    `Idea ${idea.id}: ${idea.words}`,
    idea.decided && idea.result
      ? `${RESULTS[idea.result].says}, signed by ${idea.decided.by}. ${idea.decided.reasons}`
      : "This is a draft. No architect has signed it.",
    ...answered(idea).map(({ ask, says }) => `${ask} ${says}`),
    `Reuse: ${reuse.map(({ name, owner }) => (owner ? `${name} (${owner})` : name)).join(", ") || "nothing found"}`,
    `Rules: ${rules.map(({ id, name }) => `${id} ${name}`).join(", ") || "none found"}`,
    ...(path
      ? [
          `Path: a ${path.review} design review. ${path.why.join(" ")}`,
          ...path.steps.map(({ who, does }, i) => `${String(i + 1)}. ${who}: ${does}`),
        ]
      : []),
  ].join("\n");
}
