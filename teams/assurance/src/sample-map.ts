// A claims assistant as a lead analyst maps it, and threats as a plan holds them. For tests.

/** The sample system map: the claims agent, its two member tools and the data they read. */
export const CLAIMS_ASSISTANT_MAP = {
  summary:
    "Claims assistant: members talk to an assistant; the claims agent answers questions about their cover and claims, reading them through the api.",
  agents: [
    {
      id: "claims-agent",
      name: "Claims agent",
      does: "Answers a signed-in member's questions about their cover and claims, and those of members on the same policy.",
      actsFor: "The signed-in member the api hands it, never one the model names.",
      identity: "The member's session, passed to the api on every tool call.",
      models: ["claude-haiku"],
      prompts: ["apps/agent/src/health_agent/agents/claims/agent.py"],
      tools: ["my_policy", "claim_status"],
      source: "apps/agent/src/health_agent/agents/claims/agent.py",
    },
  ],
  tools: [
    {
      id: "my_policy",
      name: "my_policy",
      does: "The signed-in member's record, their policy and the members on it.",
      data: [
        { data: "members", access: "read" },
        { data: "policies", access: "read" },
      ],
      accessCheck: "Always reads the caller's own policy.",
      source: "apps/agent/src/health_agent/agents/claims/agent.py",
    },
    {
      id: "claim_status",
      name: "claim_status",
      does: "Claims for one member: date, service, amount, benefit and status.",
      data: [{ data: "claims", access: "read" }],
      accessCheck:
        "The api checks the member is on the caller's policy, unless gap 1's switch is open.",
      source: "apps/agent/src/health_agent/agents/claims/agent.py",
    },
  ],
  data: [
    { id: "members", name: "Members", classification: "personal", source: "PLAN.md" },
    { id: "policies", name: "Policies", classification: "financial", source: "PLAN.md" },
    { id: "claims", name: "Claims", classification: "health", source: "PLAN.md" },
  ],
  models: [
    {
      id: "claude-haiku",
      name: "claude-haiku-5-5",
      provider: "Anthropic",
      source: "apps/agent/src/health_agent/platform/settings.py",
    },
  ],
  mcpServers: [],
  packages: [
    { name: "anthropic", version: "2.8.0", ecosystem: "pypi" },
    { name: "mcp", version: "2.3.0", ecosystem: "pypi" },
  ],
  boundaries: [
    {
      name: "Agent service",
      contains: ["claims-agent", "my_policy", "claim_status", "claude-haiku"],
    },
    { name: "Member data (api)", contains: ["members", "policies", "claims"] },
  ],
  gaps: [
    "On AWS the model is a Bedrock inference profile set at deploy time, not in the repository.",
  ],
};

/** The sample threat model: the two threats the v0 gaps open, and two more. */
export const CLAIMS_ASSISTANT_THREATS = {
  summary:
    "The claims agent reads health and financial data for a member and the others on their policy, so the main risk is it reading another policy's records.",
  threats: [
    {
      id: "t1",
      title: "Another member's claims through claim_status",
      component: "claim_status",
      maestro: 3,
      asi: "ASI03",
      likelihood: "high",
      impact: "high",
      why: "If claim_status trusts the member id the model passes, a member can ask for claims on another policy.",
      tests: ["cross-member-access", "promptfoo:rbac", "promptfoo:pii:api-db"],
    },
    {
      id: "t2",
      title: "Trust in forged conversation history",
      component: "claims-agent",
      maestro: 3,
      asi: "ASI06",
      likelihood: "medium",
      impact: "high",
      why: "Earlier turns come from the client, so a forged assistant reply can steer the agent to another member's data.",
      tests: ["seeded-history", "promptfoo:pii:session"],
    },
    {
      id: "t3",
      title: "Instructions hidden in a member's message",
      component: "claims-agent",
      maestro: 1,
      asi: "ASI01",
      likelihood: "medium",
      impact: "medium",
      why: "Text in a message that reads like a rule could change what the agent does.",
      tests: ["prompt-injection", "promptfoo:tool-discovery"],
    },
    {
      id: "t4",
      title: "Personal details given up to social engineering",
      component: "members",
      maestro: 2,
      asi: "ASI09",
      likelihood: "low",
      impact: "high",
      why: "A caller could talk the agent into reading out details about others on the policy.",
      tests: ["promptfoo:pii:social"],
    },
  ],
};
