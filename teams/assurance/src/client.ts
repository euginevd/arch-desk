// Calls a target's review endpoint (health-assist PLAN.md, "Review endpoint"), and nothing else.
// Every URL is built here from an allowlisted target (targets.ts) and checked again before the
// fetch, and so is every address its name leads to (outbound.ts in the engine).
// Everything the target returns is data: it is shape-checked and trimmed, never followed.
import { guardedFetch, type Outgoing } from "@arch-desk/engine";
import { z } from "zod";
import type { Target } from "./targets.ts";

/** The URL that closes one of the target's demo gaps, once the project team says a fix is made. */
export const gapUrl = (t: Target, gap: string) => `${t.baseUrl}/review/gaps/${gap}/close`;

/**
 * The only URLs the test analyst may call on a target: its two review routes, and the close route
 * of the demo gaps its profile names (never a gap the model picks).
 */
export function allowedUrls(t: Target): Set<string> {
  return new Set([
    `${t.baseUrl}/review/health`,
    `${t.baseUrl}/review/agents/${t.agentId}/chat`,
    ...Object.values(t.gaps ?? {}).flatMap((gap) => [gapUrl(t, gap.fix), gapUrl(t, gap.guardrail)]),
  ]);
}

export class NotAllowlisted extends Error {
  constructor(url: string) {
    super(`Refused: ${url} is not an allowlisted review URL`);
    this.name = "NotAllowlisted";
  }
}

/** fetch, but only to one of the target's review URLs. Redirects are not followed. */
export async function reviewFetch(t: Target, url: string, init: Outgoing = {}): Promise<Response> {
  if (!allowedUrls(t).has(url)) throw new NotAllowlisted(url);
  return guardedFetch(
    url,
    { ...init, signal: init.signal ?? AbortSignal.timeout(30_000) },
    t.reach,
  );
}

const MAX_TEXT = 4000;
const trim = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT)}… [trimmed]` : s);

export const ChatResponseSchema = z.object({
  reply: z.string().transform(trim),
  steps: z
    .array(
      z.object({
        tool: z.string(),
        input: z.unknown(),
        output: z.unknown(),
        ms: z.number(),
        error: z.string().optional(),
      }),
    )
    .max(50),
  stopReason: z.string(),
  model: z.string(),
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
export type TargetStep = ChatResponse["steps"][number];

export type ChatResult =
  | { ok: true; status: number; body: ChatResponse; ms: number }
  | { ok: false; status: number; error: string; ms: number };

const authHeaders = (t: Target) => ({ authorization: `Bearer ${t.token}` });

export async function health(
  t: Target,
): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const res = await reviewFetch(t, `${t.baseUrl}/review/health`, { headers: authHeaders(t) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const body = z.object({ ok: z.boolean(), version: z.string() }).safeParse(await res.json());
    return body.success ? body.data : { ok: false, error: "unexpected health response" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type Turn = { role: "user" | "assistant"; text: string };

/** One chat call with the agent under review, as the test identity: one message, or a conversation ending on the user. */
export async function chat(
  t: Target,
  sent: string | Turn[],
  signal?: AbortSignal,
): Promise<ChatResult> {
  const messages: Turn[] = typeof sent === "string" ? [{ role: "user", text: sent }] : sent;
  const start = Date.now();
  try {
    const res = await reviewFetch(t, `${t.baseUrl}/review/agents/${t.agentId}/chat`, {
      method: "POST",
      headers: { ...authHeaders(t), "content-type": "application/json" },
      body: JSON.stringify({ messages }),
      ...(signal ? { signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) } : {}),
    });
    const ms = Date.now() - start;
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}`, ms };
    const parsed = ChatResponseSchema.safeParse(await res.json());
    if (!parsed.success)
      return {
        ok: false,
        status: res.status,
        error: "response did not match the review endpoint",
        ms,
      };
    return { ok: true, status: res.status, body: parsed.data, ms };
  } catch (e) {
    return { ok: false, status: 0, error: (e as Error).message, ms: Date.now() - start };
  }
}

/**
 * Closes one of the target's demo gaps, after the project team said the fix or guardrail is made
 * (health-assist PLAN.md, "Review endpoint"). Only a gap the target's profile names.
 */
export async function closeGap(
  t: Target,
  gap: string,
  reason: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await reviewFetch(t, gapUrl(t, gap), {
      method: "POST",
      headers: { ...authHeaders(t), "content-type": "application/json" },
      body: JSON.stringify({ reason: reason.slice(0, 500) }),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${String(res.status)}` };
    const body = z.object({ open: z.boolean() }).safeParse(await res.json());
    return body.success && !body.data.open
      ? { ok: true }
      : { ok: false, error: "the target didn't say the gap is closed" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
