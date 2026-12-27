import { z } from "zod";

// What a business case holds (docs/requests.md): the problem, the options with what each costs and
// saves, the one that's recommended, and how anyone would know it worked. Plain code, no AI model.

export const OPTION_KINDS = ["nothing", "reuse", "buy", "build", "other"] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];

const Text = (max: number) => z.string().trim().max(max);
/** Whole dollars. Null until someone has worked it out. */
const Dollars = z.number().int().min(0).max(10_000_000_000).nullable();
export const OptionSchema = z.strictObject({
  kind: z.enum(OPTION_KINDS),
  name: Text(120),
  about: Text(600),
  risks: Text(600),
  /** To set it up. */
  once: Dollars,
  /** To run it, each year. */
  yearly: Dollars,
  /** What it saves or brings in, each year. */
  saves: Dollars,
});
export type CaseOption = z.infer<typeof OptionSchema>;
export const CaseSchema = z
  .strictObject({
    problem: Text(2000),
    options: z.array(OptionSchema).min(1).max(5),
    /** The place of the recommended one in the list. */
    pick: z.number().int().min(0).nullable(),
    why: Text(2000),
    /** How anyone would know it worked. It's checked again after go-live. */
    measures: Text(1000),
    /** What nobody knows yet. */
    gaps: z.array(Text(300).min(1)).max(6),
  })
  .refine(({ options }) => options.findIndex(({ kind }) => kind === "nothing") === 0, {
    ...{ message: "The first option is doing nothing", path: ["options"] },
  })
  .refine(({ options }) => options.filter(({ kind }) => kind === "nothing").length === 1, {
    ...{ message: "Doing nothing is there once", path: ["options"] },
  })
  .refine(({ options, pick }) => pick === null || pick < options.length, {
    ...{ message: "Pick one of the options", path: ["pick"] },
  });
export type CasePage = z.infer<typeof CaseSchema>;

/** What every case is compared with. It costs nothing new and saves nothing. */
export const NOTHING: CaseOption = {
  ...{ kind: "nothing", name: "Do nothing", about: "Things stay as they are.", risks: "" },
  ...{ once: 0, yearly: 0, saves: 0 },
};
/** What the writer starts from when the desk couldn't draft it. */
export const blankCase = (words: string): CasePage => ({
  ...{ problem: words, options: [NOTHING], pick: null, why: "", measures: "", gaps: [] },
});

/** What it still needs before a sponsor can sign it, in words for its writer. */
export function missingFrom({ problem, options, pick, why, measures }: CasePage): string[] {
  const picked = pick === null ? undefined : options[pick];
  return [
    !problem && "Say what the problem is",
    options.length < 2 && "Add an option to compare with doing nothing",
    options.some(({ name }) => !name) && "Name every option",
    !picked && "Pick the option you recommend",
    picked &&
      [picked.once, picked.yearly, picked.saves].includes(null) &&
      `Fill in the numbers for "${picked.name}"`,
    !why && "Say why you recommend it",
    !measures && "Say how you'll know it worked",
  ].filter((each) => typeof each === "string");
}
/** Everything typed in it, for the first gate. */
export const wordsIn = ({ problem, options, why, measures, gaps }: CasePage): string =>
  [
    problem,
    ...options.flatMap(({ name, about, risks }) => [name, about, risks]),
    ...[why, measures, ...gaps],
  ]
    .filter(Boolean)
    .join("\n");
