// The chat agent: one Durable Object per conversation, streaming answers from Claude.
import { AIChatAgent } from '@cloudflare/ai-chat';
import { createAnthropic } from '@ai-sdk/anthropic';
import { convertToModelMessages, streamText } from 'ai';
import type { Env } from '../env';
import { MODEL, SYSTEM_PROMPT } from './profile';

export class ChatAgent extends AIChatAgent<Env> {
  async onChatMessage() {
    const anthropic = createAnthropic({ apiKey: this.env.ANTHROPIC_API_KEY });
    const result = streamText({
      model: anthropic(MODEL),
      system: SYSTEM_PROMPT,
      messages: await convertToModelMessages(this.messages),
    });
    return result.toUIMessageStreamResponse();
  }
}
