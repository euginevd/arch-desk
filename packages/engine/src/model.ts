import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

export type { LanguageModel } from "ai";

/** The model an agent runs on, unless something says otherwise. */
export const DEFAULT_MODEL = "claude-sonnet-5-6";

/** The model, reached, from the installation's own key. */
export function anthropicModel(opts: {
  apiKey: string;
  /** Sent as the anthropic-workspace-id header when the key is scoped to a workspace. */
  workspaceId?: string;
  model: string;
}): LanguageModel {
  const anthropic = createAnthropic({
    // Fixed here. Left out, a stray ANTHROPIC_BASE_URL could send designs and the key elsewhere.
    baseURL: "https://api.anthropic.com/v1",
    // Bearer auth, as the Workers version sent it. A key not scoped to one workspace must name
    // its workspace on every request, hence the header.
    authToken: opts.apiKey,
    headers: opts.workspaceId ? { "anthropic-workspace-id": opts.workspaceId } : undefined,
  });
  return anthropic(opts.model);
}

/** A model an organisation can pick, and who serves it. */
export interface ModelOption {
  /** As agent.yaml and the record name it. */
  id: string;
  name: string;
  /** Which connection reaches it: a provider, or an organisation's own cloud. */
  provider: string;
  /** What this one keeps, when it isn't what the provider's others keep (providers.ts). */
  keeps?: string;
}

/** The list to pick from. A second provider is one more line here, and one more connection. */
export const MODELS: readonly ModelOption[] = [
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", provider: "anthropic" },
  { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", provider: "anthropic" },
  {
    id: "claude-opus-5-6",
    name: "Claude Opus 5.6",
    provider: "anthropic",
    keeps:
      "Anthropic keeps what's sent to this model for 30 days, even with a zero data retention agreement, unless it has said your organisation qualifies.",
  },
];

/** What an organisation picked: one model for every agent, or one for some of them. */
export interface ModelChoice {
  all?: string;
  agents?: Record<string, string>;
}

/** The model an agent runs on: its own choice, then the organisation's, then the agent's file. */
export const modelIdFor = (
  agent: { name: string; model: string },
  choice: ModelChoice = {},
): string => choice.agents?.[agent.name] ?? choice.all ?? agent.model;

/** The model can't be used, in words for the person who picked it. */
export class ModelRefused extends Error {}

export interface ModelSource {
  options?: readonly ModelOption[];
  /** How to reach each provider, by name. */
  connect: Record<string, (model: string) => LanguageModel>;
  choice?: ModelChoice;
  /**
   * Whether this agent has an accuracy score on this model. Nobody can switch to a model until
   * every agent it would run has one (docs/architecture.md 6).
   */
  scored?: (agent: { name: string; version: string }, model: string) => boolean;
}

/** Reaches each agent's model, once it's allowed to run on it. */
export function modelsFrom(source: ModelSource) {
  const { options = MODELS, connect, choice = {}, scored = () => false } = source;
  return (agent: { name: string; version: string; model: string }): LanguageModel => {
    const id = modelIdFor(agent, choice);
    const option = options.find((each) => each.id === id);
    if (!option) throw new ModelRefused(`${id} isn't on the list of models.`);
    if (id !== agent.model && !scored(agent, id)) {
      throw new ModelRefused(
        `${agent.name}@${agent.version} has no accuracy score on ${option.name}, so it can't switch to it.`,
      );
    }
    const reach = connect[option.provider];
    if (!reach) throw new ModelRefused(`Nothing connects to ${option.provider} here.`);
    return reach(id);
  };
}
