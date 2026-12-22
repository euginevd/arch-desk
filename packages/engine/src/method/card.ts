// An agent card: one review agent, written down. Its job, the method steps it covers, its tools
// and what each tells the model, its prompt, the shape of its output, its limits, and a version
// with a changelog. A review records the card version each step ran on.
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Sub, Team } from "../trace.ts";

export interface AgentCard {
  id: string;
  name: string;
  /** Semver. Any change to what the model sees, or to the limits, needs a new version. */
  version: string;
  /** Newest first. The first entry is for the current version. */
  changelog: { version: string; date: string; note: string }[];
  /** One sentence: what the agent is for. */
  job: string;
  /** The method sub-steps it covers. */
  steps: Sub[];
  teams: Team[];
  /** Each tool the agent may call, and the description the model sees. */
  tools: Record<string, string>;
  /** The system prompt. */
  prompt: string;
  /** What the agent must hand back, checked by code. */
  output: { tool: string; schema: z.ZodType };
  limits: { maxSteps: number; maxOutputTokens: number };
}

/** Everything about a card that the model sees or that bounds it, in a stable form. */
export function cardContent(card: AgentCard): unknown {
  return {
    id: card.id,
    tools: card.tools,
    prompt: card.prompt,
    output: { tool: card.output.tool, schema: z.toJSONSchema(card.output.schema) },
    limits: card.limits,
  };
}

/** A short fingerprint of some content: it changes when the content does. */
export function fingerprint(content: unknown): string {
  return createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 16);
}

export const SEMVER = /^\d+\.\d+\.\d+$/;
