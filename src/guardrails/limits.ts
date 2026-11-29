// Light guardrails for the public demo: a per-visitor request limit at the edge and
// a cap on turns per conversation. Everything else (bot checks, spend alerts) comes later.
import type { Env } from '../env';

/** User messages one conversation may send before it must start fresh. */
export const MAX_SESSION_TURNS = 20;

/** Returns a 429 response when this visitor is over the limit, otherwise null. */
export async function overLimit(request: Request, env: Env): Promise<Response | null> {
  if (!env.VISITOR_LIMITER) return null; // not bound (e.g. tests): allow
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const { success } = await env.VISITOR_LIMITER.limit({ key: ip });
  return success ? null : new Response('Too many requests. Try again in a minute.', { status: 429 });
}
