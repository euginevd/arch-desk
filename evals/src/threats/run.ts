import {
  findingsToModel,
  modelThreats,
  type ThreatModel,
  threatModeller,
} from "@arch-desk/architecture";
import type { LanguageModel } from "@arch-desk/engine";
import { type Finding, FindingSchema, type Rule } from "@arch-desk/schemas";
import { loadDesigns, loadEvalRules, type TestDesign } from "../load.ts";
import { designOf } from "../run.ts";
import type { PlantedProblem } from "../schema.ts";

// A threat model of each test design with something planted for the security reviewer, made with the
// same call the app makes. One planted problem is kept out of the findings it's given, so it has to
// find that one by itself.

export interface ThreatCase {
  id: string;
  held: boolean;
  design: TestDesign;
  /** Every problem the security reviewer should have raised. */
  known: PlantedProblem[];
  /** The one it isn't told about. */
  kept: PlantedProblem;
}
export interface ThreatMade {
  model: ThreatModel | null;
  problem: string | null;
}

/** One case for each planted problem, so each takes a turn at being kept out. */
export const threatCases = (): ThreatCase[] =>
  loadDesigns({ heldBack: "include" }).flatMap((design) => {
    const known =
      design.versions[0]?.problems.filter((each) => each.agents.includes("security-architect")) ??
      [];
    return known.map((kept) => ({
      ...{ id: `${design.slug}:${kept.id}`, held: design.heldBack, design, known, kept },
    }));
  });

const asFinding = (each: PlantedProblem, i: number): Finding => {
  const { title, rule, where, evidence, level, why, fix } = each;
  const agent = "security-architect@2.1.0";
  return FindingSchema.parse({
    ...{ title, rule, where, evidence, level, why, fix, id: `F-${String(i + 1)}` },
    ...{ raisedBy: [agent], reasons: [{ agent, level, why, evidence }] },
    ...{ status: "open", fixedAt: null, exceptionId: null },
  });
};

export async function runThreats(
  { design, known, kept }: ThreatCase,
  on: { model: LanguageModel },
): Promise<ThreatMade> {
  const [version] = design.versions;
  if (!version) throw new Error(`${design.slug} has no version`);
  const rules: readonly Rule[] = (await loadEvalRules()).rules;
  const run = await modelThreats({
    ...{ agent: threatModeller(), design: designOf(design, version), rules, model: on.model },
    findings: findingsToModel(known.filter((each) => each !== kept).map(asFinding)),
  });
  return run.ok ? { model: run.answer, problem: null } : { model: null, problem: run.problem };
}
