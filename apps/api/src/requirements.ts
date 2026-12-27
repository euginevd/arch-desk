import { z } from "zod";
import { type CaseOption, type CasePage, NOTHING } from "./business-case.ts";
import type { Answers, CheckPage } from "./early-check.ts";

// The business requirements (docs/requests.md): what the chosen option has to do, in the parts of
// The organisation's own form that a design needs. The analyst starts them inside the business case, and finishes
// them with the solution architect. Plain code, no AI model.

const Text = (max: number) => z.string().trim().max(max);
export const RequirementsSchema = z.strictObject({
  /** One on each line, and each one can be passed or failed. */
  musts: Text(3000),
  nice: Text(2000),
  data: Text(1000),
  critical: Text(1000),
  limits: Text(1500),
});
export type Requirements = z.infer<typeof RequirementsSchema>;

/** What someone answered on the request, in words. */
export const COST: Record<string, string> = {
  "under-50k": "Under $50,000",
  "50k-500k": "$50,000 to $500,000",
  "over-500k": "More than $500,000",
};
export const DATA: Record<string, string> = {
  none: "Nothing private.",
  internal: "Internal documents.",
  personal: "People's details.",
  sensitive: "Health or money details.",
};
export const RELIED_ON: Record<string, string> = {
  team: "One team relies on it.",
  organisation: "Staff in many teams rely on it.",
  customers: "Customers rely on it.",
};

/** What the request already says, so nobody types it twice. */
export function startingWith(answers: Answers, page: CheckPage, musts = ""): Requirements {
  const rules = page.rules.filter(({ blocks }) => blocks).map(({ id, name }) => `${name} (${id})`);
  return {
    ...{ musts, nice: "" },
    data: DATA[answers.data ?? ""] ?? "",
    critical: RELIED_ON[answers.reliedOnBy ?? ""] ?? "",
    limits: rules.length ? `It has to meet: ${rules.join(", ")}.` : "",
  };
}

/** What they still need before anyone can design from them. */
export const missingIn = ({ musts, data, critical }: Requirements): string[] =>
  [
    !musts && "List what it must do",
    !data && "Say what information it holds",
    !critical && "Say how critical it is",
  ].filter((each) => typeof each === "string");

export const linesOf = (words: string): string[] =>
  words
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
export const chosenIn = ({ options, pick }: CasePage): CaseOption =>
  (pick === null ? undefined : options[pick]) ?? NOTHING;

export const money = (n: number | null) =>
  n === null ? "Not worked out" : `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-AU")}`;
/** What it saves over three years, less what it costs. */
export const overThree = ({ once, yearly, saves }: CaseOption): number | null =>
  once === null || yearly === null || saves === null ? null : (saves - yearly) * 3 - once;

/** Kept on one line, so it can't start a heading, a list or a table of its own. */
export const flat = (words: string) => words.replaceAll(/\s+/g, " ").replaceAll("|", "/").trim();
export const numbered = (words: string) =>
  linesOf(words)
    .map((each, n) => `${String(n + 1)}. ${flat(each)}`)
    .join("\n");
