// The three teams, with their agents in the order they're always shown. A preview is a team whose agents aren't connected yet, so its pages show sample data.
export const TEAMS = {
  architecture: {
    name: "Architecture Team",
    lead: "chief-architect",
    when: "Before it's built",
    page: "home",
    preview: false,
    agents: [
      ["enterprise-architect", "Enterprise reviewer"],
      ["domain-architect", "Domain reviewer"],
      ["solution-architect", "Solution reviewer"],
      ["security-architect", "Security reviewer"],
      ["chief-architect", "Chief reviewer"],
    ],
  },
  assurance: {
    name: "Assurance Team",
    lead: "lead-analyst",
    when: "Before it goes live",
    page: "go-live",
    preview: false,
    agents: [
      ["lead-analyst", "Lead analyst"],
      ["test-analyst", "Test analyst"],
      ["remediation-analyst", "Remediation analyst"],
      ["compliance-analyst", "Compliance analyst"],
    ],
    // No code is behind it yet. Pages that draw the team say so in words.
    planned: [["risk-analyst", "Risk analyst", "Checks the third-party suppliers."]],
  },
  portfolio: {
    name: "Portfolio Team",
    lead: "lead-planner",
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
