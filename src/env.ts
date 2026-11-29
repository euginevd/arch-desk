// Bindings and secrets the worker receives. Keep in step with wrangler.jsonc.
export interface Env {
  ChatAgent: DurableObjectNamespace;
  ASSETS: Fetcher;
  /** Per-visitor request limit (wrangler.jsonc "ratelimits"). */
  VISITOR_LIMITER?: RateLimit;
  ANTHROPIC_API_KEY: string;
  /** Optional: sent as the anthropic-workspace-id header when the key is scoped to a workspace. */
  ANTHROPIC_WORKSPACE_ID?: string;
}
