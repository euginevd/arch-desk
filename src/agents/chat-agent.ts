// The agent: one Durable Object per conversation, streaming answers from Claude.
// A request may name a desk (today only arch); the desk adds its instructions
// and tools, and the agent works through them step by step.
import { AIChatAgent, type OnChatMessageOptions } from '@cloudflare/ai-chat';
import { createAnthropic } from '@ai-sdk/anthropic';
import { convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, isStepCount, streamText } from 'ai';
import { getDesk } from '../desks';
import type { Env } from '../env';
import { MAX_SESSION_TURNS } from '../guardrails/limits';
import { DESK_MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS, MODEL, SYSTEM_PROMPT } from './profile';

export class ChatAgent extends AIChatAgent<Env> {
  async onChatMessage(_onFinish: unknown, options?: OnChatMessageOptions) {
    if (this.messages.filter((m) => m.role === 'user').length > MAX_SESSION_TURNS) return this.refuse();

    const desk = getDesk(options?.body?.desk);
    const workspace = this.env.ANTHROPIC_WORKSPACE_ID;
    const anthropic = createAnthropic({
      // Bearer auth, as Anthropic's own SDKs send it. A key not scoped to one workspace
      // must name its workspace on every request, hence the header.
      authToken: this.env.ANTHROPIC_API_KEY,
      headers: workspace ? { 'anthropic-workspace-id': workspace } : undefined,
    });

    const result = streamText({
      model: anthropic(MODEL),
      system: desk ? `${SYSTEM_PROMPT}\n\n${desk.instructions}` : SYSTEM_PROMPT,
      messages: await convertToModelMessages(this.messages),
      tools: desk?.tools(options?.body ?? {}),
      stopWhen: desk ? isStepCount(desk.maxSteps) : undefined,
      maxOutputTokens: desk ? DESK_MAX_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS,
      abortSignal: options?.abortSignal,
    });
    return result.toUIMessageStreamResponse();
  }

  /** Ends a session that has used up its turns, as a normal (non-error) answer. */
  private refuse() {
    const stream = createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ type: 'text-start', id: 'limit' });
        writer.write({ type: 'text-delta', id: 'limit', delta: 'This demo session has reached its limit. Start a new run to keep going.' });
        writer.write({ type: 'text-end', id: 'limit' });
      },
    });
    return createUIMessageStreamResponse({ stream });
  }
}
