import type { Rule, System } from "@arch-desk/schemas";
import {
  type Answers,
  type CheckPage,
  type Costs,
  costsOf,
  earlyCheck,
  type Kind,
  type Known,
  type Picked,
  type Worth,
} from "../../../apps/api/src/early-check.ts";
import { loadEvalRules } from "../load.ts";

// The made-up organisation the three agents that work on requests are tested in: what it already
// has, its rules, and who can back a request. The page comes from the app's own code.

const system = (code: string, name: string, owner: string, about: string): System => ({
  ...{ code, name, owner, about, company: "Banksia Homewares", lifecycle: "in use" },
  ...{ runsOn: null, dataClass: null, recoveryTier: null, yearlyCost: null, endOfLife: null },
  ...{ planned: null, live: null, phaseOut: null, plan: null, design: null },
  path: `systems/${code.toLowerCase()}.md`,
});
export const SYSTEMS: readonly System[] = [
  system(
    ...(["RFD", "Refund desk", "Head of customer service"] as const),
    "Pays approved refunds to a customer's card. It takes a refund typed in by staff, or a file of them.",
  ),
  system(
    ...(["MSG", "Customer messages", "Head of digital"] as const),
    "Sends texts and emails to customers. Any system can use it.",
  ),
  system(
    ...(["ROS", "Rosters", "Head of stores"] as const),
    "Store managers plan shifts, and staff see their shifts on a phone. Staff can ask to swap a shift, and the manager agrees in the app.",
  ),
  system(
    ...(["ARC", "Document archive", "Head of finance"] as const),
    "Keeps scanned letters, invoices and forms, and finds them by name, number or date.",
  ),
  system(
    ...(["BKG", "Room booking", "Head of property"] as const),
    "Staff book meeting rooms and see which are free.",
  ),
  system(
    ...(["PRB", "Price book", "Head of buying"] as const),
    "The old list of prices for paper catalogues. Two people still look things up in it.",
  ),
];
export const SPONSORS = [
  { id: "p-amara", name: "Amara Singh" },
  { id: "p-joel", name: "Joel Whitby" },
] as const;

export async function known(past: Known["past"] = []): Promise<Known> {
  const { rules } = (await loadEvalRules()) as { rules: readonly Rule[] };
  return { past, systems: SYSTEMS, pages: [], rules };
}

/** A request as far as it's got, the way the app hands it to an agent. */
export interface RequestGiven {
  words: string;
  title: string;
  kind: Kind;
  answers: Answers;
  worth?: Worth;
  facts?: string[];
  /** What the sponsor and the person wrote to each other. */
  notes?: { from: "them" | "sponsor"; words: string }[];
  /** What the desk picked for the page. */
  picks: Picked[];
  /** Why it was backed, for a case. */
  because?: string;
}
export const ASKER = "Priya Nolan";
const SPONSOR = SPONSORS[0].name;

export async function requestOf(given: RequestGiven) {
  const { words, title, kind, answers, worth, facts = [], notes = [], picks, because } = given;
  const costs: Costs | null = worth ? costsOf(worth) : null;
  const asked = { words: `${title}. ${words}`, kind };
  const page: CheckPage = earlyCheck(asked, answers, await known(), picks);
  const at = "2026-12-29T00:00:00.000Z";
  return {
    ...{ words, title, kind, answers, costs, facts, page, by: ASKER, joined: [] },
    sponsor: SPONSOR,
    decided: because ? { at, reasons: because } : null,
    notes: notes.map((each, i) => ({
      ...{ id: String(i), own: false, at, onCase: false, words: each.words },
      by: each.from === "them" ? ASKER : SPONSOR,
    })),
  };
}
