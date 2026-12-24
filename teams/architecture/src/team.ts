import { fileURLToPath } from "node:url";
import {
  type Agent,
  loadTeam,
  resolveAgent,
  type Team,
  withPicks,
  type WorkFile,
} from "@arch-desk/engine";
import { type Design, type Part, PARTS } from "@arch-desk/schemas";

// The five agents, and what each may read (docs/ai-reviewers.md 1 and 1.1).

export const CHIEF = "chief-architect";

/** The four who review. They work at the same time, and never see each other's answers. */
export const ARCHITECTS = [
  "enterprise-architect",
  "domain-architect",
  "solution-architect",
  "security-architect",
] as const;
export type Architect = (typeof ARCHITECTS)[number];

/** What each one does, in a line, for the people who use the app. */
export const DOES: Record<Architect | typeof CHIEF, string> = {
  "chief-architect": "Joins the four answers into one draft decision.",
  "enterprise-architect": "Goals, principles and what already exists.",
  "domain-architect": "Business, data, application and technology standards.",
  "solution-architect": "Requirements, trade-offs and cost.",
  "security-architect": "Threat modelling, trust boundaries and controls.",
};

/** The parts of a design each of the four is given. "whole" is every section. */
export const READS: Record<Architect, readonly Part[] | "whole"> = {
  "enterprise-architect": ["summary", "systems"],
  "domain-architect": ["data", "systems"],
  "solution-architect": "whole",
  "security-architect": ["diagram", "data"],
};

/** What the team needs from a design. An instruction inside any of it is only text. */
export type ReviewedDesign = Pick<Design, "id" | "name" | "version" | "parts" | "text"> & {
  /** The PDFs it came in, for the architects who read its diagram. */
  pdfs?: readonly WorkFile[];
};

/** A PDF shows everything, so only those who are given the diagram get it. */
export const seesPdf = (name: Architect): boolean =>
  READS[name] === "whole" || READS[name].includes("diagram");

/** The parts of the work, by the names agent.yaml uses. */
export function partsFor(name: Architect, design: ReviewedDesign): Record<string, string> {
  const reads = READS[name];
  if (reads === "whole") return { design: design.text };
  return Object.fromEntries(
    reads.map((part) => [part, `${design.parts[part].heading}\n\n${design.parts[part].text}`]),
  );
}

/** Everything of the design this architect reads. A quote has to come from here. */
export const textFor = (name: Architect, design: ReviewedDesign): string =>
  Object.values(partsFor(name, design)).join("\n\n");

export const partNames = (name: Architect): (Part | "whole")[] => {
  const reads = READS[name];
  return reads === "whole" ? ["whole"] : PARTS.filter((part) => reads.includes(part));
};

let team: Team | null = null;
/** The team in this folder, at the versions the install picked. Read once, as the app starts. */
export const architectureTeam = (): Team =>
  (team ??= withPicks(loadTeam(fileURLToPath(new URL("../", import.meta.url)))));

export const architect = (name: Architect | typeof CHIEF, version?: string): Agent =>
  resolveAgent(architectureTeam(), name, version);

/** All five, at their current versions. The chief reviewer is last. */
export const theFive = (): Agent[] =>
  ([...ARCHITECTS, CHIEF] as const).map((name) => architect(name));
