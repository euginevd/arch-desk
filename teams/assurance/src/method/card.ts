// An agent card: one go-live agent, put together. Its persona, version, tools and limits come from
// its own folder (teams/assurance/<id>/). What's left here is what the app's code needs to run it:
// what each tool tells the model, and the shape of its output.
import { fileURLToPath } from "node:url";
import { type Agent, loadTeam, resolveAgent, withPicks } from "@arch-desk/engine";
import { z } from "zod";

/** The part of a card that's code. A change here needs a new method version. */
export interface CardCode {
  /** The agent's folder. */
  id: string;
  name: string;
  /** One sentence: what the agent is for. */
  job: string;
  /** The method sub-steps it covers. */
  steps: string[];
  teams: string[];
  /** Each tool the app can lend it, and the description the model sees. */
  tools: Record<string, string>;
  /** What the agent must hand back, checked by code. */
  output: { tool: string; schema: z.ZodType };
}

export interface AgentCard extends CardCode {
  version: string;
  changelog: Agent["changelog"];
  /** The system prompt. */
  prompt: string;
  limits: { maxSteps: number; maxOutputTokens: number; maxTokens: number; maxMs: number };
}

/** The team's own folder, which holds each agent's. */
export const TEAM_FOLDER = fileURLToPath(new URL("../../", import.meta.url));

/** At the versions the install picked. */
const TEAM = withPicks(loadTeam(TEAM_FOLDER));

/** A card at one version of its agent, or the current one. It has only the tools its file names. */
export function cardOf(code: CardCode, version?: string, team = TEAM): AgentCard {
  const agent = resolveAgent(team, code.id, version);
  return {
    ...code,
    version: agent.version,
    changelog: agent.changelog,
    prompt: agent.system,
    tools: Object.fromEntries(
      agent.tools.map((name) => {
        const words = code.tools[name];
        if (!words) throw new Error(`${agent.ref} needs a tool this app doesn't have: ${name}.`);
        return [name, words];
      }),
    ),
    limits: {
      maxSteps: agent.limits.steps,
      maxOutputTokens: agent.limits.outputTokens,
      maxTokens: agent.limits.totalTokens,
      maxMs: agent.limits.minutes * 60_000,
    },
  };
}

/** Everything about a card that the model sees or that bounds it, in a stable form. */
export function cardContent(card: AgentCard): unknown {
  return { ...(codeContent(card) as object), prompt: card.prompt, limits: card.limits };
}

/** The same, for the part that's code. */
export function codeContent(code: CardCode): unknown {
  return {
    id: code.id,
    tools: code.tools,
    output: { tool: code.output.tool, schema: z.toJSONSchema(code.output.schema) },
  };
}
