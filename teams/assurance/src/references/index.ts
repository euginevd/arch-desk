// Framework references, each checked against its primary source (AGENTS.md). The threat model,
// the tests and the evidence pack use only what is listed here.
export * from "./maestro.ts";
export * from "./owasp-agentic.ts";
export * from "./controls.ts";

export interface Reference {
  framework: string;
  id: string;
  title: string;
  source: string;
  checked: string;
}
