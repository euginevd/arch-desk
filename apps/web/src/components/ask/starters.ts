import type { Me } from "../../api";
import type { Route } from "../../route";

const PATTERN = "Which pattern should I use for an AI agent?";
const NEEDS_ME = "What needs me today?";
const MOST_BROKEN = "Which rule gets broken the most?";

/** Three questions worth asking here. Each is one this person's roles can get an answer to. */
export function starters(me: Me, { page, path }: Route): string[] {
  const can = (action: string) => me.can.includes(action);
  const signs = can("decisions.decide");
  const picks: (string | false | undefined)[] = [];
  if (["designs", "requests"].includes(page) && path[0] && can("designs.read")) {
    picks.push(
      `What is still open on ${path[0]}?`,
      signs ? `Is ${path[0]} ready to sign?` : `What should we fix first on ${path[0]}?`,
      `Which rules does ${path[0]} break?`,
    );
  }
  if (page === "designs" && signs) picks.push("Which designs are stuck, and why?");
  if (page === "standards" && can("rules.read")) {
    picks.push(
      signs && MOST_BROKEN,
      PATTERN,
      signs && "Which designs send data overseas?",
      "Which rules must every design meet?",
      "What do the rules say about personal data?",
    );
  }
  if (page === "decisions" && can("decisions.read")) {
    picks.push(
      signs && "What is ready for me to sign?",
      "Which exceptions end soon?",
      "Which designs were sent back, and why?",
    );
  }
  if (page === "go-live" && can("testing.read")) picks.push("Which go-live reviews are open?");
  if (signs) picks.push(NEEDS_ME, "What is stuck?", PATTERN);
  else if (can("decisions.recommend")) picks.push(NEEDS_ME, "What is stuck?", PATTERN);
  if (can("designs.submit")) {
    picks.push(PATTERN, "What is missing from our designs?", "What is still open on our designs?");
  }
  // An admin and an operator can ask about nothing else.
  if (can("rules.publish") || (can("rules.read") && picks.length === 0)) {
    picks.push(
      "Which rules must every design meet?",
      PATTERN,
      "What do the rules say about personal data?",
    );
  }
  if (can("exceptions.read")) {
    picks.push("Which exceptions end soon?", "What was signed this month?");
  }
  if (can("audit.read"))
    picks.push("What changed in the last week?", "Who signed in today?", "Which settings changed?");
  return [...new Set(picks.filter((each) => typeof each === "string"))].slice(0, 3);
}
