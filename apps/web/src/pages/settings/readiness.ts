import type { Tone } from "@arch-desk/ui";
import type { Team } from "../../api";

/**
 * How ready a product is, from what's built and what was evaluated. Being switched on isn't part
 * of it, and nothing here says "ready": that's for a person to decide.
 */
export function readinessOf({ built, evaluated }: Team): {
  badges: { tone: Tone; label: string }[];
  says: string;
} {
  const whole = built.got === built.of;
  const badges: { tone: Tone; label: string }[] = [
    whole
      ? { tone: "good", label: "Implemented" }
      : { tone: "warn", label: "Partially implemented" },
    evaluated.got === 0
      ? { tone: "neutral", label: "Not evaluated" }
      : evaluated.got < evaluated.of
        ? { tone: "warn", label: "Partly evaluated" }
        : { tone: "good", label: "Evaluated" },
  ];
  const agents = whole
    ? `All ${String(built.of)} agents are built`
    : `${String(built.got)} of ${String(built.of)} agents are built`;
  const tried =
    evaluated.got === 0
      ? "none has been evaluated"
      : evaluated.got === evaluated.of
        ? "every one has been evaluated"
        : `${String(evaluated.got)} have been evaluated`;
  return { badges, says: `${agents}, and ${tried}.` };
}
