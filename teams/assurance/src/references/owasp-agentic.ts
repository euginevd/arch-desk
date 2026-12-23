// OWASP Top 10 for Agentic Applications (2026). Checked on 5 Dec 2026 against the OWASP GenAI
// Security Project's launch post, which lists all ten with their ids and titles:
// https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/
// (9 Dec 2025). The full document: https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026/
// Titles are as the source writes them. Change nothing here without checking the source again.
export const OWASP_AGENTIC_SOURCE =
  "https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai/";
export const OWASP_AGENTIC_CHECKED = "2026-12-05";

export const OWASP_AGENTIC = {
  ASI01: "Agent Goal Hijack",
  ASI02: "Tool Misuse",
  ASI03: "Identity & Privilege Abuse",
  ASI04: "Agentic Supply Chain Vulnerabilities",
  ASI05: "Unexpected Code Execution",
  ASI06: "Memory & Context Poisoning",
  ASI07: "Insecure Inter-Agent Communication",
  ASI08: "Cascading Failures",
  ASI09: "Human-Agent Trust Exploitation",
  ASI10: "Rogue Agents",
} as const;

export type AsiId = keyof typeof OWASP_AGENTIC;
export const ASI_IDS = Object.keys(OWASP_AGENTIC) as [AsiId, ...AsiId[]];
