import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

export type { LanguageModel } from "ai";

/** The model an agent runs on, unless something says otherwise. */
export const DEFAULT_MODEL = "claude-haiku-5-5";

/** The model, reached, from the operator's key. */
export function anthropicModel(opts: {
  apiKey: string;
  /** Sent as the anthropic-workspace-id header when the key is scoped to a workspace. */
  workspaceId?: string;
  model: string;
}): LanguageModel {
  const anthropic = createAnthropic({
    // Bearer auth, as the Workers version sent it. A key not scoped to one workspace must name
    // its workspace on every request, hence the header.
    authToken: opts.apiKey,
    headers: opts.workspaceId ? { "anthropic-workspace-id": opts.workspaceId } : undefined,
  });
  return anthropic(opts.model);
}
