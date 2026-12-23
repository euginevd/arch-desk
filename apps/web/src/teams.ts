// The three teams, for the sign-in page and the switcher in the header. The lead comes first. A
// preview is a team whose agents aren't connected yet, so its pages show sample data.
export const TEAMS = {
  architecture: {
    name: "Architecture Team",
    when: "Before it's built",
    page: "home",
    preview: false,
    line: "Pick up where your reviews left off.",
    agents: [
      ["chief-architect", "Chief"],
      ["enterprise-architect", "Enterprise"],
      ["domain-architect", "Domain"],
      ["solution-architect", "Solution"],
      ["security-architect", "Security"],
    ],
  },
  assurance: {
    name: "Assurance Team",
    when: "Before it goes live",
    page: "testing",
    preview: true,
    line: "Pick up where your tests left off.",
    agents: [
      ["lead-analyst", "Lead"],
      ["test-analyst", "Test"],
      ["remediation-analyst", "Remediation"],
      ["compliance-analyst", "Compliance"],
      ["risk-analyst", "Risk"],
    ],
  },
  portfolio: {
    name: "Portfolio Team",
    when: "Across every system",
    page: "portfolio",
    preview: true,
    line: "Pick up where your plans left off.",
    agents: [
      ["lead-planner", "Lead"],
      ["application-planner", "Application"],
      ["technology-planner", "Technology"],
      ["cost-planner", "Cost"],
      ["roadmap-planner", "Roadmap"],
    ],
  },
} as const;

/** The page someone's opening says which team. Home and the shared pages show Architecture. */
export function teamFor(page: string) {
  return Object.values(TEAMS).find((team) => team.page === page) ?? TEAMS.architecture;
}

export type TeamId = keyof typeof TEAMS;
