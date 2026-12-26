import type { Approval } from "./approvals.ts";
import {
  chosenIn,
  COST,
  DATA,
  flat,
  linesOf,
  money,
  numbered,
  overThree,
  RELIED_ON,
} from "./requirements.ts";
import type { WorkRequest } from "./requests.ts";

// What each stage made, as a page to download: the request, the business case and the business
// requirements. A design has its evidence pack. They're written from what's saved, as Markdown, and
// pdf-file.ts draws them.

export const STAGE_PAGES = ["request", "case", "requirements"] as const;
export type StagePage = (typeof STAGE_PAGES)[number];
export const STAGE_NAMES: Record<StagePage, string> = {
  ...{ request: "Request", case: "Business case", requirements: "Business requirements" },
};
const RESULT = { "go-ahead": "Go ahead", "use-existing": "Use what we have", "not-now": "Not now" };

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-AU", {
    ...({ day: "numeric", month: "long", year: "numeric" } as const),
    timeZone: "Australia/Sydney",
  });
const facts = (rows: (readonly [string, string | null])[]) =>
  `| | |\n| --- | --- |\n${rows.flatMap(([a, b]) => (b ? [`| ${a} | ${flat(b)} |`] : [])).join("\n")}`;
/** A heading and its words, or nothing when there are none. */
const part = (title: string, words: string) => (words ? [`## ${title}`, words] : []);
const approved = (step: Approval | undefined) =>
  step && `${step.agreed ? "Agreed" : "Said no"}: ${step.who}, ${day(step.at)}`;

/** Null when this person can't read it, or there isn't one yet. */
export function stagePage(request: WorkRequest, which: StagePage): string | null {
  const { casePage, requirements, page, answers, decided, approvals } = request;
  const name = flat(request.title ?? request.words).slice(0, 160);
  const said = (step: Approval["step"]) => approved(approvals.find((each) => each.step === step));
  const top = (rows: (readonly [string, string | null])[]) => [
    `# ${name}`,
    facts([["Request", request.id], ["Asked by", `${request.by}, ${day(request.at)}`], ...rows]),
  ];
  const lines: Record<StagePage, () => string[] | null> = {
    request: () => [
      ...top([
        ["Sponsor", request.sponsor],
        [
          "Answer",
          decided &&
            request.result &&
            `${RESULT[request.result]}, ${day(decided.at)}. ${decided.reasons}`,
        ],
        ["Rough cost", COST[answers.cost ?? ""] ?? "Not known yet"],
        ["Information", DATA[answers.data ?? ""] ?? "Not known yet"],
        ["Who relies on it", RELIED_ON[answers.reliedOnBy ?? ""] ?? "Not known yet"],
        [
          "The problem today",
          request.costs && `About ${request.costs.hoursAYear.toLocaleString("en-AU")} hours a year`,
        ],
      ]),
      ...part("The ask", flat(request.words)),
      ...part("What we already have", page.reuse.map((each) => `- ${flat(each.name)}`).join("\n")),
      ...part(
        "Rules likely to apply",
        page.rules.map((each) => `- ${flat(each.name)} (${each.id})`).join("\n"),
      ),
    ],
    case: () => {
      if (!casePage) return null;
      const chosen = chosenIn(casePage);
      const signed = request.caseSignedAt;
      return [
        ...top([
          ["Written by", request.case?.writer ?? "Nobody yet"],
          [
            "Signed by",
            signed ? `${request.sponsor ?? ""}, ${day(signed)}` : "Not signed. This is a draft.",
          ],
          ["Review board", said("board") ?? null],
          ["Money", said("money") ?? null],
        ]),
        ...part("The problem", linesOf(casePage.problem).map(flat).join("\n\n")),
        ...part(
          "The options",
          [
            "| Option | To set up | To run, a year | Saves, a year | Over three years |",
            "| --- | --- | --- | --- | --- |",
            ...casePage.options.map(
              (each) =>
                `| ${flat(each.name)}${each === chosen ? " **(recommended)**" : ""} | ${money(each.once)} | ${money(each.yearly)} | ${money(each.saves)} | ${money(overThree(each))} |`,
            ),
          ].join("\n"),
        ),
        ...part("Why the recommended one", linesOf(casePage.why).map(flat).join("\n\n")),
        ...part("What could go wrong", flat(chosen.risks)),
        ...part("How we'll know it worked", linesOf(casePage.measures).map(flat).join("\n\n")),
        ...part("Still to find out", casePage.gaps.map((each) => `- ${flat(each)}`).join("\n")),
      ];
    },
    requirements: () =>
      requirements && [
        ...top([
          ["Sponsor", request.sponsor],
          ["Written by", request.case?.writer ?? "Nobody yet"],
          ["Solution architect", request.architect ?? "Nobody yet"],
          [
            "Finished",
            request.requirementsDoneAt
              ? day(request.requirementsDoneAt)
              : "Not finished. This is a draft.",
          ],
          ["Chosen option", casePage && chosenIn(casePage).name],
        ]),
        ...part("Must have", numbered(requirements.musts)),
        ...part("Nice to have", numbered(requirements.nice)),
        ...part("Data", linesOf(requirements.data).map(flat).join("\n\n")),
        ...part("How critical", linesOf(requirements.critical).map(flat).join("\n\n")),
        ...part("Limits", linesOf(requirements.limits).map(flat).join("\n\n")),
      ],
  };
  return lines[which]()?.join("\n\n") ?? null;
}
