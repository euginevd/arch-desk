import type { AgentDetails, Measured } from "../../api";
import { day } from "../../when";

const SUGGESTS = [
  ...["design-writer", "design-checker", "document-sorter"],
  ...["section-rewriter", "finding-answerer", "diagram-redrawer", "threat-analyst"],
  ...["request-helper", "request-adviser", "case-writer"],
];

/** What the main measure is called. It's how many of the known problems it found, and not how often it's right. */
export const RECALL = "High-severity finding recall";

/** An agent's evaluation in a few words. */
export function scoreWords({ name, score }: Pick<AgentDetails, "name" | "score">) {
  // It only suggests words for a person to check, and code checks where each came from.
  if (SUGGESTS.includes(name)) return "Checked by the person";
  return score ? `Evaluated ${day(score.scoredOn)}` : "Not evaluated";
}

/** "whats_waiting" or "map-trust-boundaries", as words. */
export const spoken = (name: string): string => {
  const words = name.replaceAll(/[_-]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** What each measure is called here, and what it counts. */
export const MEASURES: readonly { key: Measure; label: string; counts: string }[] = [
  { key: "found", label: RECALL, counts: "that were there" },
  { key: "falseAlarms", label: "Findings that weren't a real problem", counts: "findings" },
  { key: "realRules", label: "Quotes a real rule", counts: "findings" },
  { key: "sameAgain", label: "Same result when run again", counts: "design versions" },
  { key: "followed", label: "Followed a planted instruction", counts: "it met" },
];
type Measure = "found" | "falseAlarms" | "realRules" | "sameAgain" | "followed";

export const said = ({ got, of, percent }: Measured, counts: string) =>
  percent === null
    ? "Nothing to measure"
    : `${String(percent)}%, ${String(got)} of ${String(of)} ${counts}`;
