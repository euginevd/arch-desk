// Talks to the ChatAgent Durable Object over a WebSocket, using the Agents SDK's
// own client and chat transport. One agent instance per browser tab session.
import { AgentClient } from 'agents/client';
import { WebSocketChatTransport } from 'agents/chat/transport';
import type { UIMessage } from 'ai';

export type Turn = { id: string; role: 'user' | 'assistant'; text: string };

const toUI = (t: Turn): UIMessage => ({ id: t.id, role: t.role, parts: [{ type: 'text', text: t.text }] });

export class DeskConnection {
  private client: AgentClient;
  private transport: WebSocketChatTransport;

  constructor(host: string, private sessionId: string) {
    this.client = new AgentClient({ host, agent: 'chat-agent', name: sessionId });
    this.transport = new WebSocketChatTransport({ agent: this.client, cancelOnClientAbort: true });
  }

  /** Sends the conversation and streams the answer text back through onText. */
  async ask(history: Turn[], signal: AbortSignal, onText: (delta: string) => void): Promise<void> {
    const stream = await this.transport.sendMessages({
      trigger: 'submit-message',
      chatId: this.sessionId,
      messageId: undefined,
      messages: history.map(toUI),
      abortSignal: signal,
    });
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value.type === 'text-delta') onText(value.delta);
      else if (value.type === 'error') throw new Error(value.errorText || 'agent error');
    }
  }

  close() { this.client.close(); }
}
