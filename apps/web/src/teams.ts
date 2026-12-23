// The three teams, with the lead of each first. A
// preview is a team whose agents aren't connected yet, so its pages show sample data.
export const TEAMS = {
  architecture: {
    name: "Architecture Team",
    when: "Before it's built",
    page: "home",
    preview: false,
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
    agents: [
      ["lead-planner", "Lead"],
      ["application-planner", "Application"],
      ["technology-planner", "Technology"],
      ["cost-planner", "Cost"],
      ["roadmap-planner", "Roadmap"],
    ],
  },
} as const;
