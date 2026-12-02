// Talks to the ChatAgent Durable Object over a WebSocket, using the Agents SDK's own
// client and chat transport. One agent instance per session id.
import { AgentClient } from 'agents/client';
import { WebSocketChatTransport } from 'agents/chat/transport';
import type { UIMessage, UIMessageChunk } from 'ai';

export type Turn = { id: string; role: 'user' | 'assistant'; text: string };
export type { UIMessageChunk };

const toUI = (t: Turn): UIMessage => ({ id: t.id, role: t.role, parts: [{ type: 'text', text: t.text }] });

export class DeskConnection {
  private client: AgentClient;
  private transport: WebSocketChatTransport;
  private body: Record<string, unknown> = {};

  constructor(host: string, private sessionId: string) {
    this.client = new AgentClient({ host, agent: 'chat-agent', name: sessionId });
    this.transport = new WebSocketChatTransport({
      agent: this.client,
      cancelOnClientAbort: true,
      prepareBody: () => this.body,
    });
  }

  /** Sends the conversation (plus optional body fields, e.g. the desk) and hands every stream chunk to onChunk. */
  async run(history: Turn[], body: Record<string, unknown>, signal: AbortSignal, onChunk: (c: UIMessageChunk) => void) {
    this.body = body;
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
      if (value.type === 'error') throw new Error(value.errorText || 'agent error');
      onChunk(value);
    }
  }

  /** Text-only convenience for the chat panel. */
  ask(history: Turn[], signal: AbortSignal, onText: (delta: string) => void) {
    return this.run(history, {}, signal, (c) => { if (c.type === 'text-delta') onText(c.delta); });
  }

  close() { this.client.close(); }
}

/** The arch-desk host, taken from the script tag that loaded this bundle. */
export const scriptHost = (script: HTMLScriptElement | null) =>
  (script?.src ? new URL(script.src) : new URL(location.href)).host;
