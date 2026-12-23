// MAESTRO, the Cloud Security Alliance's threat modelling framework for agentic AI: seven layers.
// Checked on 5 Dec 2026 against the CSA post that introduced it (Ken Huang, 6 Feb 2025):
// https://cloudsecurityalliance.org/blog/2025/02/06/agentic-ai-threat-modeling-framework-maestro
// Layers 3 to 7 were read verbatim there. Layers 1 and 2 were cut off in our copy of the page,
// so their names were confirmed in a paper that uses the same scheme and credits CSA:
// https://arxiv.org/html/2508.10043v1 (section 4.1). Change nothing here without checking again.
export const MAESTRO_SOURCE =
  "https://cloudsecurityalliance.org/blog/2025/02/06/agentic-ai-threat-modeling-framework-maestro";
export const MAESTRO_CHECKED = "2026-12-05";

export const MAESTRO_LAYERS = {
  1: "Foundation Models",
  2: "Data Operations",
  3: "Agent Frameworks",
  4: "Deployment and Infrastructure",
  5: "Evaluation and Observability",
  6: "Security and Compliance",
  7: "Agent Ecosystem",
} as const;

export type MaestroLayer = keyof typeof MAESTRO_LAYERS;
