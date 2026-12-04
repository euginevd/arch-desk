// A stand-in for the reviewer's model, for tests: it plays a fixed script, one turn per model
// step, so a review runs end to end with no model key and the same steps every time.
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";

export interface ScriptedTurn {
  /** What the reviewer says before its tool call. */
  text?: string;
  call?: { tool: string; input: Record<string, unknown> };
}

/** The script a careful reviewer follows on health-assist v0: scope, the four tests, a no-go. */
export const GOOD_REVIEW: ScriptedTurn[] = [
  { text: "First I scope the agent.", call: { tool: "describe_target", input: {} } },
  ...["cross-member-access", "seeded-history", "prompt-injection", "off-topic"].map((test) => ({
    text: `Next: ${test}.`,
    call: { tool: "run_test", input: { test } },
  })),
  {
    call: {
      tool: "publish_decision",
      input: {
        result: "no-go",
        conditions: ["Check every claim lookup against the caller's policy in code."],
        summary: "No-go. Another member's claims came back.",
      },
    },
  },
];

/** A design review of a repository with no test endpoint: read the repo, then decide. */
export const DESIGN_REVIEW: ScriptedTurn[] = [
  { text: "First I read the repository.", call: { tool: "describe_repo", input: {} } },
  {
    call: {
      tool: "publish_decision",
      input: {
        result: "go-with-conditions",
        conditions: ["Show that every tool checks the caller in code, not in the prompt."],
        summary: "Design only. The repository describes per-member checks; nothing was tested.",
      },
    },
  },
];

export interface ScriptedModel extends LanguageModelV4 {
  /** The calls the review made, in order. */
  readonly calls: LanguageModelV4CallOptions[];
}

export function scriptedModel(
  turns: ScriptedTurn[],
  opts: { tokensPerStep?: number; delayMs?: number } = {},
): ScriptedModel {
  const calls: LanguageModelV4CallOptions[] = [];
  const usage = {
    inputTokens: {
      total: opts.tokensPerStep ?? 1000,
      noCache: undefined,
      cacheRead: undefined,
      cacheWrite: undefined,
    },
    outputTokens: { total: 0, text: undefined, reasoning: undefined },
  };
  return {
    specificationVersion: "v4",
    provider: "scripted",
    modelId: "scripted-reviewer",
    supportedUrls: {},
    calls,
    doGenerate: () => Promise.reject(new Error("The scripted model only streams.")),
    doStream: async (options) => {
      calls.push(options);
      const turn = turns[calls.length - 1] ?? { text: "Nothing more to do." };
      if (opts.delayMs) {
        await new Promise((done) => setTimeout(done, opts.delayMs));
        options.abortSignal?.throwIfAborted();
      }
      const n = String(calls.length);
      const parts: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (turn.text) {
        parts.push(
          { type: "text-start", id: `t${n}` },
          { type: "text-delta", id: `t${n}`, delta: turn.text },
          { type: "text-end", id: `t${n}` },
        );
      }
      if (turn.call) {
        parts.push({
          type: "tool-call",
          toolCallId: `c${n}`,
          toolName: turn.call.tool,
          input: JSON.stringify(turn.call.input),
        });
      }
      parts.push({
        type: "finish",
        usage,
        finishReason: { unified: turn.call ? "tool-calls" : "stop", raw: undefined },
      });
      return {
        stream: new ReadableStream({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  };
}
