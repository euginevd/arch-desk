// Stand-ins for the five planners' models, for tests and dry runs. Each one reads the list it's
// given and answers by simple rules, so a whole plan runs with no key and the same way every time.
import { type Answers, answering, type Given, ruleIds } from "@arch-desk/architecture/testing";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import type { PlanFinding } from "@arch-desk/schemas";
import type { Costs, Findings, Join, Roadmap } from "./answers.ts";
import { daysTo, SOON_DAYS } from "./list.ts";
import { CHECKERS, LEAD } from "./team.ts";

export { type Answers, answering, type Given } from "@arch-desk/architecture/testing";

export interface Entry {
  code: string;
  name: string;
  /** Null when the list says blank. */
  field: (name: string) => string | null;
}

/** The systems in a planner's prompt that aren't retired. */
export const entriesIn = (given: Given): Entry[] =>
  given
    .part("systems")
    .split(/\n\n(?=[A-Za-z][\w-]*: .*\ncompany: )/)
    .map((text): Entry => {
      const [, code = "", name = ""] = /^([\w-]+): (.*)$/m.exec(text) ?? [];
      return {
        code,
        name,
        field: (field) => {
          const value = new RegExp(`^${field}: (.*)$`, "m").exec(text)?.[1] ?? "blank";
          return value === "blank" ? null : value;
        },
      };
    })
    .filter((each) => each.field("lifecycle") !== "retired");

const blanks = (given: Given, field: string) =>
  entriesIn(given)
    .filter((each) => each.field(field) === null)
    .map((each) => each.code);

/** Two systems with the same first words for what they do are a double-up. */
export function application(given: Given): Findings {
  const jobs = new Map<string, Entry[]>();
  for (const each of entriesIn(given)) {
    const job = each.field("what it does")?.split(".")[0];
    if (job) jobs.set(job, [...(jobs.get(job) ?? []), each]);
  }
  return {
    gaps: blanks(given, "owner"),
    findings: [...jobs].flatMap(([job, own]) =>
      own.length < 2
        ? []
        : [
            {
              kind: "double-up" as const,
              title: `${own.map((each) => each.name).join(" and ")} do the same job`,
              systems: own.map((each) => each.code),
              rule: ruleIds(given)[0] ?? null,
              evidence: own.map((each) => ({ system: each.code, quote: `what it does: ${job}` })),
              why: "The same work is paid for more than once.",
              fix: `Keep ${own[0]?.name ?? ""}, and move the rest onto it.`,
            },
          ],
    ),
    checked: "Every owner, and what each system does.",
  };
}

/** Each date that's passed or soon, and anything the list says can't be changed or restored. */
export function technology(given: Given): Findings {
  const today = given.part("today").slice(0, 10);
  const all = entriesIn(given);
  const ending = all.flatMap((each) => {
    const date = each.field("end of life");
    return date && daysTo(today, date) <= SOON_DAYS
      ? [
          {
            kind: "end-of-life" as const,
            title: `Support for ${each.name} ends on ${date}`,
            systems: [each.code],
            rule: null,
            evidence: [{ system: each.code, quote: `end of life: ${date}` }],
            why: "Faults stop being fixed after that day.",
            fix: `Replace what it runs on by ${date}.`,
          },
        ]
      : [];
  });
  const debt = all.flatMap((each) => {
    const words = /[^.]*can't be (?:changed|tested|restored|patched)[^.]*/
      .exec(each.field("what it does") ?? "")?.[0]
      .trim();
    return words
      ? [
          {
            kind: "technical-debt" as const,
            title: `${each.name} is hard to change`,
            systems: [each.code],
            rule: null,
            evidence: [{ system: each.code, quote: words }],
            why: "A fault could stop the work it does.",
            fix: "Make it safe to change first.",
          },
        ]
      : [];
  });
  return {
    gaps: blanks(given, "end of life"),
    findings: [...ending, ...debt],
    checked: "Every end-of-life date, and what each system runs on.",
  };
}

export const cost = (given: Given): Costs => ({
  costs: entriesIn(given).map((each) => {
    const yearly = each.field("yearly cost");
    return { system: each.code, yearly: yearly === null ? null : Number(yearly.split(" ")[0]) };
  }),
  options: application(given).findings.map((each) => ({
    title: `Stop ${each.systems.slice(1).join(" and ")}`,
    stops: each.systems.slice(1),
    why: `${each.systems[0] ?? ""} already does this work.`,
  })),
  checked: "Every yearly cost in the list.",
});

/** One step for each finding: improve debt, replace what's ending, retire the second of two. */
export function roadmap(given: Given): Roadmap {
  const { findings } = JSON.parse(given.part("findings")) as { findings: PlanFinding[] };
  const dates = new Map(entriesIn(given).map((each) => [each.code, each.field("end of life")]));
  const steps: Roadmap["steps"] = [];
  const gone = new Set<string>();
  for (const each of findings) {
    const change =
      each.kind === "double-up" ? "retire" : each.kind === "end-of-life" ? "replace" : "improve";
    const systems = (change === "retire" ? each.systems.slice(1) : each.systems).filter(
      (code) => !gone.has(code),
    );
    if (!systems.length) continue;
    if (change !== "improve") for (const code of systems) gone.add(code);
    steps.push({
      title: `${change.charAt(0).toUpperCase()}${change.slice(1)} ${systems.join(" and ")}`,
      change,
      systems,
      by: dates.get(systems[0] ?? "") ?? null,
      waitsFor: steps.length && change === "retire" ? [steps.length] : [],
      why: `It fixes ${each.id}.`,
    });
  }
  return { steps, clashes: [] };
}

export function draft(given: Given): Join {
  const { steps } = JSON.parse(given.part("roadmap")) as Pick<Roadmap, "steps">;
  const { findings } = JSON.parse(given.part("findings")) as { findings: PlanFinding[] };
  const changed = (code: string) => steps.findLast((each) => each.systems.includes(code))?.change;
  const stays = (code: string) => ["improve", undefined].includes(changed(code));
  return {
    summary: "Most systems stay. The changes on the roadmap come first.",
    results: entriesIn(given).map(({ code }) => {
      const result = changed(code) ?? "keep";
      const twin = findings
        .find((each) => each.kind === "double-up" && each.systems.includes(code))
        ?.systems.find((each) => each !== code && stays(each));
      return {
        system: code,
        result,
        replacedBy: result === "retire" || result === "replace" ? (twin ?? null) : null,
        why: result === "keep" ? "Nothing in the list calls for a change." : "See the roadmap.",
      };
    }),
    disagreements: [],
  };
}

export const scope = (given: Given) => ({
  planners: CHECKERS.map((agent) => ({
    agent,
    rules: ruleIds(given),
    focus: "Look at every system.",
  })),
});

const USUAL: Record<string, Answers> = {
  [LEAD]: (given) => (given.part("task").startsWith("Scope") ? scope(given) : draft(given)),
  "application-planner": application,
  "technology-planner": technology,
  "cost-planner": cost,
  "roadmap-planner": roadmap,
};

/** The whole team. Anyone in `over` answers with that instead. */
export function standInPlanners(
  over: Record<string, Answers> = {},
  /** What the record says it ran on, and what it used. */
  as: { model?: string; tokens?: { input: number; output: number } } = {},
) {
  const models = new Map<string, LanguageModel>();
  return (agent: Agent): LanguageModel => {
    const model =
      models.get(agent.name) ??
      answering(
        over[agent.name] ?? USUAL[agent.name] ?? (() => null),
        as.model ?? agent.model,
        as.tokens,
      );
    models.set(agent.name, model);
    return model;
  };
}
