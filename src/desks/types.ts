import type { ToolSet } from 'ai';

/** A desk: one job the agent does on the desk page, with its own tools over demo data. */
export interface Desk {
  id: 'arch' | 'golive';
  /** Instructions added to the shared agent profile for this desk. */
  instructions: string;
  /**
   * Called once per run, so a desk can keep per-run state in its tools. Gets the run
   * request's body: treat every field as untrusted.
   */
  tools: (body: Record<string, unknown>) => ToolSet;
  /** Upper bound on model steps (each tool round is one step). */
  maxSteps: number;
}

export type Severity = 'critical' | 'high' | 'medium' | 'low';
