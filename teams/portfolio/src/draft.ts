import {
  higher,
  type Level,
  type NewPlanFinding,
  type PlanCosts,
  type PlanDraft,
  type PlanFinding,
  type PlanOpenPoint,
  type RoadmapStep,
  type System,
  SYSTEM_GAP_LABEL,
  SYSTEM_GAPS,
} from "@arch-desk/schemas";
import type { Costs, Join, Roadmap } from "./answers.ts";
import type { Checks } from "./handout.ts";
import { daysTo, running, SOON_DAYS, total } from "./list.ts";
import type { PlanInput } from "./team.ts";

// Turns the planners' answers into the findings and the plan. The levels, the gaps, the owners and
// every sum are worked out here, so no wording can change them.

/**
 * How serious a finding is. Breaking a must rule is high and a should rule is medium. Support that
 * has ended is high, and support that ends within a year is at least medium.
 */
export function levelOf(finding: NewPlanFinding, input: PlanInput): Level {
  const rule = input.rules.find((each) => each.id === finding.rule);
  const byRule: Level = rule ? (rule.strength === "must" ? "high" : "medium") : "low";
  if (finding.kind !== "end-of-life") return byRule;
  const days = input.systems
    .filter((each) => finding.systems.includes(each.code))
    .flatMap((each) => (each.endOfLife ? daysTo(input.today, each.endOfLife) : []));
  const nearest = Math.min(...days);
  return higher(byRule, nearest < 0 ? "high" : nearest <= SOON_DAYS ? "medium" : "low");
}

const numbered = (letter: string, i: number) => `${letter}-${String(i + 1).padStart(2, "0")}`;

/** Every finding with its number and level, the most serious first. */
export function findingsFrom(checks: Checks, input: PlanInput): PlanFinding[] {
  const order = { high: 0, medium: 1, low: 2 };
  return [checks.application, checks.technology]
    .flatMap(({ agent, answer }) =>
      answer.findings.map((each) => ({ ...each, raisedBy: agent, level: levelOf(each, input) })),
    )
    .sort((a, b) => order[a.level] - order[b.level])
    .map((each, i) => ({ ...each, id: numbered("P", i) }));
}

const named = (systems: readonly System[]) =>
  systems.map((each) => (each.name === each.code ? each.code : `${each.name} (${each.code})`));

/** What nobody has given. It's worked out from the list itself, not from what a planner said. */
export function gapsOf(input: PlanInput, join: Join, roadmap: Roadmap): PlanOpenPoint[] {
  const gap = (text: string, systems: readonly System[] = []): PlanOpenPoint => ({
    kind: "gap",
    // A long list is cut in words only. The codes beside it are whole.
    text: text.length > 4000 ? `${text.slice(0, 3990)}...` : text,
    systems: systems.map((each) => each.code),
  });
  const live = running(input.systems);
  const byGap = SYSTEM_GAPS.flatMap((field) => {
    const blank = live.filter((each) => each[field] === null);
    return blank.length
      ? [gap(`${SYSTEM_GAP_LABEL[field]}: ${named(blank).join(", ")}.`, blank)]
      : [];
  });
  const unlisted = live.filter((each) => each.path === null);
  const alone = join.results.filter((each) => each.result === "replace" && !each.replacedBy);
  const open = live.filter((each) => alone.some(({ system }) => system === each.code));
  return [
    ...input.problems.map((text) => gap(`A file in the list couldn't be read. ${text}`)),
    ...byGap,
    ...(unlisted.length
      ? [gap(`Signed here, but not in the list yet: ${named(unlisted).join(", ")}.`, unlisted)]
      : []),
    ...(open.length
      ? [gap(`Nothing in the list takes over from ${named(open).join(", ")}.`, open)]
      : []),
    ...(roadmap.steps.length
      ? [
          gap(
            "The list has no cost for making a change, so this plan's costs are yearly ones only.",
          ),
        ]
      : []),
  ];
}

export function costsFrom(input: PlanInput, costs: Costs, join: Join): PlanCosts {
  const live = running(input.systems);
  const pick = (codes: readonly string[]) => live.filter((each) => codes.includes(each.code));
  const results = new Map(join.results.map((each) => [each.system, each]));
  const stays = live.filter((each) =>
    ["keep", "improve"].includes(results.get(each.code)?.result ?? ""),
  );
  const alone = live.filter((each) => {
    const { result, replacedBy } = results.get(each.code) ?? {};
    return result === "replace" && !replacedBy;
  });
  const after = total(stays);
  return {
    systems: live.map((each) => ({ system: each.code, yearly: each.yearlyCost })),
    now: total(live),
    // Nobody knows yet what an unnamed replacement costs, so it's missing, not free.
    after: { ...after, missing: [...after.missing, ...alone.map((each) => each.code)] },
    options: costs.options.map((each) => ({ ...each, saves: total(pick(each.stops)) })),
  };
}

export function roadmapFrom(input: PlanInput, roadmap: Roadmap): RoadmapStep[] {
  const owners = new Map(input.systems.map((each) => [each.code, each.owner]));
  return roadmap.steps.map((step, i) => ({
    ...step,
    id: numbered("R", i),
    owners: [...new Set(step.systems.flatMap((code) => owners.get(code) ?? []))],
    waitsFor: [...new Set(step.waitsFor)].map((each) => numbered("R", each - 1)),
  }));
}

export function draftFrom(given: {
  input: PlanInput;
  checks: Checks;
  findings: PlanFinding[];
  roadmap: Roadmap;
  join: Join;
  draftedBy: string;
  at: string;
}): PlanDraft {
  const { input, checks, findings, roadmap, join } = given;
  return {
    summary: join.summary,
    openPoints: [
      ...gapsOf(input, join, roadmap),
      ...join.disagreements.map(({ text, systems }): PlanOpenPoint => ({
        kind: "disagreement",
        text,
        systems,
      })),
      ...roadmap.clashes.map(({ steps, text }): PlanOpenPoint => ({
        kind: "clash",
        text,
        systems: [...new Set(steps.flatMap((each) => roadmap.steps[each - 1]?.systems ?? []))],
      })),
    ],
    results: join.results,
    roadmap: roadmapFrom(input, roadmap),
    findings,
    costs: costsFrom(input, checks.cost.answer, join),
    draftedBy: given.draftedBy,
    draftedAt: given.at,
  };
}
