import type { SectionId } from "@arch-desk/checks";
import type { Approval } from "./approvals.ts";
import { chosenIn, flat, linesOf, money, numbered, overThree } from "./requirements.ts";
import type { WorkRequest } from "./requests.ts";

// What the earlier phases already say, put where a solution design needs it. The architect finds each
// part marked "Check this" in the draft, so nothing counts as theirs until they've read it. Plain
// code, no AI model.

export function sectionsFrom(request: WorkRequest): Partial<Record<SectionId, string>> {
  const { casePage: page, requirements, approvals, page: check } = request;
  if (!page || !requirements) throw new Error("There's nothing to design from yet");
  const chosen = chosenIn(page);
  const left = overThree(chosen);
  const said = (step: Approval["step"]) => approvals.find((each) => each.step === step);
  const [board, paid] = [said("board"), said("money")];
  const all: Partial<Record<SectionId, string>> = {
    summary: [
      page.problem,
      `**What was chosen:** ${flat(chosen.name)}. ${flat(chosen.about)}`,
      `**What it must do:**\n\n${numbered(requirements.musts)}`,
      requirements.nice && `**Nice to have:**\n\n${numbered(requirements.nice)}`,
      `**How we'll know it worked:** ${flat(page.measures)}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    data: requirements.data,
    systems: check.reuse
      .map(({ name, about, why }) => `- **${flat(name)}:** ${flat(why ?? about ?? "Already here")}`)
      .join("\n"),
    security: [
      requirements.limits,
      check.rules.map(({ id, name, owner }) => `- ${name} (${id}). Owner: ${owner}`).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n"),
    availability: requirements.critical,
    cost: [
      `${money(chosen.once)} to set up, and ${money(chosen.yearly)} a year to run. It saves ${money(chosen.saves)} a year.`,
      left !== null && `Over three years, that's ${money(left)} after costs.`,
      paid && `${paid.who} approved the money.`,
    ]
      .filter(Boolean)
      .join(" "),
    decisions: [
      page.options
        .map(
          (each) =>
            `- **${flat(each.name)}${each === chosen ? " (chosen)" : ""}:** ${flat(each.about) || "To compare with"}`,
        )
        .join("\n"),
      `**Why:** ${flat(page.why)}`,
      board && `${board.who} agreed to it.${board.note ? ` ${flat(board.note)}` : ""}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
  return Object.fromEntries(Object.entries(all).filter(([, words]) => linesOf(words).length));
}
