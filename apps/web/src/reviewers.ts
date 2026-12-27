/** The AI reviewers, in the order they're always shown. The chief is last, and joins what the others found. */
export const REVIEWERS = [
  ["enterprise-architect", "Enterprise reviewer"],
  ["domain-architect", "Domain reviewer"],
  ["solution-architect", "Solution reviewer"],
  ["security-architect", "Security reviewer"],
  ["chief-architect", "Chief reviewer"],
] as const;
export const CHIEF = "chief-architect";
