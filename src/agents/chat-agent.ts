// The chat agent: one Durable Object per conversation, streaming answers from Claude.
import { AIChatAgent } from '@cloudflare/ai-chat';
import { createAnthropic } from '@ai-sdk/anthropic';
import { convertToModelMessages, streamText } from 'ai';
import type { Env } from '../env';
import { MAX_OUTPUT_TOKENS, MODEL, SYSTEM_PROMPT } from './profile';

export class ChatAgent extends AIChatAgent<Env> {
  async onChatMessage() {
    const workspace = this.env.ANTHROPIC_WORKSPACE_ID;
    const anthropic = createAnthropic({
      // Bearer auth, as Anthropic's own SDKs send it. A key not scoped to one workspace
      // must name its workspace on every request, hence the header.
      authToken: this.env.ANTHROPIC_API_KEY,
      headers: workspace ? { 'anthropic-workspace-id': workspace } : undefined,
    });
    const result = streamText({
      model: anthropic(MODEL),
      system: SYSTEM_PROMPT,
      messages: await convertToModelMessages(this.messages),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });
    return result.toUIMessageStreamResponse();
  }
}
