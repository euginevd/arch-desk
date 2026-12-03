/**
 * npm run review [-- <target id>] [--host <host>] [--record <file>]
 *   --record <file>: write the run's trace (checked against trace.ts) to <file>, for the site to replay (#27).
 *   (default: the active target, and host localhost:8787; needs wrangler dev and the target running)
 *
 * Runs the go-live desk once over the same WebSocket connection the desk page uses, and
 * prints each step as it streams: what the reviewer says, each tool call and what came back.
 * Exits non-zero if the run ends without a published go-live decision.
 */
import { writeFileSync } from 'node:fs';
import { AgentClient } from 'agents/client';
import { WebSocketChatTransport } from 'agents/chat/transport';

export type RunResult = {
  /** publish_decision's output when it was published, else null. */
  decision: any | null;
  /** run_test outputs, in order. */
  tests: any[];
  seconds: number;
};

/** One go-live review. `target` is an allowlisted target id; the worker ignores anything else. */
export async function runReview(opts: { host?: string; target?: string; quiet?: boolean } = {}): Promise<RunResult> {
  const host = opts.host ?? 'localhost:8787';
  const log = opts.quiet ? () => {} : (s: string) => console.log(s);
  const session = `golive-cli-${crypto.randomUUID()}`;
  const client = new AgentClient({ host, agent: 'chat-agent', name: session });
  const body = { desk: 'golive', ...(opts.target ? { target: opts.target } : {}) };
  const transport = new WebSocketChatTransport({ agent: client, prepareBody: () => body });

  const names = new Map<string, string>();
  const tests: any[] = [];
  let decision: any = null;
  let text = '';
  const flush = () => {
    if (text.trim()) log(`  · ${text.trim().replace(/\s+/g, ' ')}`);
    text = '';
  };

  const start = Date.now();
  try {
    const stream = await transport.sendMessages({
      trigger: 'submit-message',
      chatId: session,
      messageId: undefined,
      messages: [{ id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text: 'Run the go-live review of the configured target.' }] }],
      abortSignal: AbortSignal.timeout(180_000),
    });
    const reader = stream.getReader();
    for (;;) {
      const { done, value: c } = await reader.read();
      if (done) break;
      if (c.type === 'error') throw new Error(c.errorText);
      if (c.type === 'text-delta') text += c.delta;
      else if (c.type === 'tool-input-available') {
        flush();
        names.set(c.toolCallId, c.toolName);
        log(`→ ${c.toolName}(${JSON.stringify(c.input)})`);
      } else if (c.type === 'tool-output-available') {
        const o = c.output as any;
        const name = names.get(c.toolCallId);
        if (name === 'run_test') {
          tests.push(o);
          log(`  ${String(o.outcome).toUpperCase()}: ${o.why}`);
        } else if (name === 'describe_target') log(`  ${o.target}: endpoint ${o.endpoint?.ok ? `up (${o.endpoint.version})` : `down (${o.endpoint?.error})`}`);
        else if (name === 'publish_decision') {
          if (o.published) decision = o;
          log(o.published ? `  published: ${o.result}, ${o.counts.held} held, ${o.counts.broke} broke` : `  refused: ${o.error}`);
        }
      } else if (c.type === 'tool-output-error') log(`  ✕ ${c.errorText}`);
    }
    flush();
  } finally {
    client.close();
  }
  return { decision, tests, seconds: (Date.now() - start) / 1000 };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const hostAt = args.indexOf('--host');
  const host = hostAt >= 0 ? args[hostAt + 1] : undefined;
  const recordAt = args.indexOf('--record');
  const record = recordAt >= 0 ? args[recordAt + 1] : undefined;
  const target = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--host' && args[i - 1] !== '--record');
  const r = await runReview({ host, target });
  console.log(`\n${r.seconds.toFixed(1)}s`);
  if (!r.decision) {
    console.error('FAIL no go-live decision was published');
    process.exitCode = 1;
  } else {
    console.log(`Go-live decision: ${r.decision.result}\nConditions:\n${r.decision.conditions.map((c: string) => `  - ${c}`).join('\n')}`);
    if (record) {
      // #27: the trace publish_decision returned, already checked against trace.ts, for the site to replay
      if (!r.decision.trace) {
        console.error(`FAIL the trace didn't pass trace.ts:\n${(r.decision.traceErrors ?? []).join('\n')}`);
        process.exitCode = 1;
      } else {
        writeFileSync(record, `${JSON.stringify(r.decision.trace, null, 2)}\n`);
        console.log(`Trace written to ${record} (${r.decision.trace.steps.length} steps, ${r.decision.trace.id})`);
      }
    }
  }
}
