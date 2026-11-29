// Worker entry: routes /agents/* requests to the agents and serves the local test page from public/.
import { routeAgentRequest } from 'agents';
import type { Env } from './env';

// Durable Object classes must be exported from the entry module.
export { ChatAgent } from './agents/chat-agent';

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (await routeAgentRequest(request, env)) ?? new Response('Not found', { status: 404 });
  },
} satisfies ExportedHandler<Env>;
