import type { ToolSet } from 'ai';

/** A desk: one job the agent does on the desk page, with its own tools over demo data. */
export interface Desk {
  id: 'cloud' | 'arch' | 'partner';
  /** Instructions added to the shared agent profile for this desk. */
  instructions: string;
  tools: ToolSet;
  /** Upper bound on model steps (each tool round is one step). */
  maxSteps: number;
}

export type Severity = 'critical' | 'high' | 'medium' | 'low';
