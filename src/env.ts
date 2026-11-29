// Bindings and secrets the worker receives. Keep in step with wrangler.jsonc.
export interface Env {
  ChatAgent: DurableObjectNamespace;
  ANTHROPIC_API_KEY: string;
}
