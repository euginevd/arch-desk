// Worker entry: applies the visitor limit, routes /agents/* to the agent, and serves
// the scripts (widget.js, desk.js) and test pages from public/.
import { routeAgentRequest } from 'agents';
import type { Env } from './env';
import { overLimit } from './guardrails/limits';

// Durable Object classes must be exported from the entry module.
export { ChatAgent } from './agents/chat-agent';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/agents/')) {
      const limited = await overLimit(request, env);
      if (limited) return limited;
      return (await routeAgentRequest(request, env)) ?? new Response('Not found', { status: 404 });
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
