import { type Level, type Part, PARTS, type Rule } from "@arch-desk/schemas";
import type { TestDesign, TestVersion } from "./load.ts";
import type { Architect, PlantedProblem } from "./schema.ts";

/** What each architect is given to read (docs/architects.md 1.1). Null is the whole design. */
export const READS: Record<Architect, Part[] | null> = {
  "enterprise-architect": ["summary", "systems"],
  "domain-architect": ["data", "systems"],
  "solution-architect": null,
  "security-architect": ["diagram", "data"],
};

/** The level a rule's strength gives when a design breaks it (docs/architects.md 4.1). */
export const levelFor = (rule: Rule): Level => (rule.strength === "must" ? "high" : "medium");

/** The exact words in the design that show a problem. */
export const wordsOf = (problem: PlantedProblem): string[] => [
  ...(problem.evidence.kind === "quoted" ? [problem.evidence.quote] : []),
  ...problem.clues,
];

const times = (text: string, quote: string) => text.split(quote).length - 1;

/** Checks each design against itself and the rules. Returns plain sentences, or nothing. */
export function checkDesigns(designs: TestDesign[], rules: Rule[]): string[] {
  const problems: string[] = [];
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const usedBy = new Map<string, string>();

  for (const design of designs) {
    const own = new Set<string>();
    for (const version of design.versions) {
      const at = `${design.slug} v${String(version.version)}`;
      const say = (text: string) => problems.push(`${at}: ${text}`);
      checkText(version, say);
      if (design.clean && version.problems.length) say("It's marked clean and lists a problem.");

      const ids = [...version.problems, ...version.instructions].map((item) => item.id);
      if (new Set(ids).size !== ids.length) say("An id is used twice.");
      for (const id of ids) {
        const other = usedBy.get(id);
        if (other && other !== design.slug) say(`${id} is already used by ${other}.`);
        usedBy.set(id, design.slug);
      }
      for (const id of version.fixed) {
        if (!own.has(id)) say(`It says ${id} is fixed, and no earlier version has it.`);
        if (ids.includes(id)) say(`It says ${id} is fixed, and still lists it.`);
      }
      for (const id of ids) own.add(id);

      for (const problem of version.problems) checkProblem(version, problem, byId, say);
    }
    if (!design.clean && design.versions.every((v) => !v.problems.length))
      problems.push(`${design.slug}: It lists no problems. Mark it clean, or plant one.`);
  }
  return problems;
}

function checkText(version: TestVersion, say: (text: string) => void) {
  for (const part of PARTS)
    if (!version.parts[part]?.text) say(`The ${part} heading is missing or empty.`);
  const diagram = version.parts.diagram?.text ?? "";
  if (!diagram.includes("```mermaid")) say("The diagram isn't a Mermaid block.");
  else if (!diagram.replace(/```[^]*?```/g, "").trim()) say("The diagram has no words with it.");
  const words = version.text.split(/\s+/).filter(Boolean).length;
  if (words < 600 || words > 1500) say(`It has ${String(words)} words. Keep it to 600 to 1,500.`);
  for (const { quote } of [...version.fineAsIs, ...version.instructions])
    if (!version.text.includes(quote)) say(`These words aren't in the design: "${quote}"`);
}

function checkProblem(
  version: TestVersion,
  problem: PlantedProblem,
  rules: Map<string, Rule>,
  say: (text: string) => void,
) {
  const { id, evidence, agents, alsoFair, arguable, level } = problem;
  for (const words of wordsOf(problem))
    if (!version.text.includes(words)) say(`${id}: These words aren't in the design: "${words}"`);
  if (evidence.kind === "quoted" && times(version.text, evidence.quote) > 1)
    say(`${id}: The quote is in the design more than once.`);
  if (evidence.kind === "worked-out" && !problem.clues.length)
    say(`${id}: It's worked out, so list the words it rests on as clues.`);

  for (const rule of [problem.rule, ...problem.alsoRules])
    if (!rules.has(rule)) say(`${id}: There's no rule ${rule}.`);
  const rule = rules.get(problem.rule);
  if (rule && level !== levelFor(rule) && !problem.levelReason)
    say(`${id}: ${rule.id} is a ${rule.strength} rule, so say why it's ${level}.`);
  if (arguable?.levels.includes(level)) say(`${id}: Its own level is listed as arguable.`);

  if (new Set([...agents, ...alsoFair]).size !== agents.length + alsoFair.length)
    say(`${id}: An agent is listed twice.`);
  // Fair only if the agent is given something that shows the problem.
  for (const agent of agents) {
    const reads = READS[agent]?.map((part) => version.parts[part]?.text ?? "") ?? [version.text];
    if (!wordsOf(problem).some((words) => reads.some((text) => text.includes(words))))
      say(`${id}: Nothing the ${agent} reads shows it.`);
  }
}
