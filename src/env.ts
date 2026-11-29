// Bindings and secrets the worker receives. Keep in step with wrangler.jsonc.
export interface Env {
  ChatAgent: DurableObjectNamespace;
  ANTHROPIC_API_KEY: string;
  /** Optional: sent as the anthropic-workspace-id header when the key is scoped to a workspace. */
  ANTHROPIC_WORKSPACE_ID?: string;
}
