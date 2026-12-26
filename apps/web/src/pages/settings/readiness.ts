import type { Tone } from "@arch-desk/ui";
import type { Team } from "../../api";

/**
 * How ready a feature's agents are, from what was evaluated. Being switched on isn't part of it, and
 * nothing here says "ready": that's for a person to decide.
 */
export function readinessOf({ agents, evaluated: { got, of } }: Team): {
  badges: { tone: Tone; label: string }[];
  says: string;
} {
  const badge: { tone: Tone; label: string } =
    got === 0
      ? { tone: "neutral", label: "Not evaluated" }
      : got < of
        ? { tone: "neutral", label: "Partly evaluated" }
        : { tone: "good", label: "Evaluated" };
  const tried =
    got === 0
      ? "None of them has been evaluated."
      : got === of
        ? "Every one has been evaluated."
        : `${String(got)} of its ${String(agents.length)} agents have been evaluated.`;
  return { badges: [badge], says: tried };
}
