// The three teams, with the lead of each first. A
// preview is a team whose agents aren't connected yet, so its pages show sample data.
export const TEAMS = {
  architecture: {
    name: "Architecture Team",
    when: "Before it's built",
    page: "home",
    preview: false,
    agents: [
      ["chief-architect", "Chief architect"],
      ["enterprise-architect", "Enterprise architect"],
      ["domain-architect", "Domain architect"],
      ["solution-architect", "Solution architect"],
      ["security-architect", "Security architect"],
    ],
  },
  assurance: {
    name: "Assurance Team",
    when: "Before it goes live",
    page: "go-live",
    preview: false,
    agents: [
      ["lead-analyst", "Lead analyst"],
      ["test-analyst", "Test analyst"],
      ["remediation-analyst", "Remediation analyst"],
      // The fifth, the risk analyst, isn't built yet, so nothing here names it.
      ["compliance-analyst", "Compliance analyst"],
    ],
  },
  portfolio: {
    name: "Portfolio Team",
    when: "Across every system",
    page: "portfolio",
    preview: false,
    agents: [
      ["lead-planner", "Lead planner"],
      ["application-planner", "Application planner"],
      ["technology-planner", "Technology planner"],
      ["cost-planner", "Cost planner"],
      ["roadmap-planner", "Roadmap planner"],
    ],
  },
} as const;
