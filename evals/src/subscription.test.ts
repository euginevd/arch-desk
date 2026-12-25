import { runAgent } from "@arch-desk/engine";
import { architect } from "@arch-desk/architecture";
import { generateText, type ModelMessage, tool } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { planModel, PlanStopped, type Query } from "./subscription.ts";

const MODEL = "claude-haiku-5-5";
const TOKEN = "made-up-token";
const DOMAIN = architect("domain-architect");
/** Claude Code, saying these things. It keeps what it was asked. */
function saying(...messages: Record<string, unknown>[]) {
  const asked: Parameters<Query>[0][] = [];
  const query = (ask: Parameters<Query>[0]) => {
    asked.push(ask);
    return (async function* () {
      yield* messages as { type: string }[];
      await Promise.resolve();
    })();
  };
  return { asked, query };
}
const run = (query: Query, onStopped?: (why: PlanStopped) => void) =>
  runAgent({
    agent: DOMAIN,
    model: planModel({ token: TOKEN, model: MODEL, query, onStopped }),
    input: Object.fromEntries(DOMAIN.reads.map((part) => [part, "Made up."])),
    output: z.object({ ok: z.boolean() }),
  });
const answered = {
  ...{ type: "result", subtype: "success", is_error: false },
  structured_output: { answer: { ok: true } },
  usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 7 },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("a test on a Claude plan", () => {
  it("hands back the answer and what it used, and gives Claude Code no tools and no other key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "a-key");
    vi.stubEnv("SESSION_KEY", "another");
    const { asked, query } = saying(
      { type: "assistant", message: { model: `${MODEL}-20260101` } },
      answered,
    );
    const ended = await run(query);
    expect(ended).toMatchObject({ ok: true, answer: { ok: true } });
    expect(ended.tokens).toMatchObject({ input: 15, output: 7 });
    const { options } = asked[0] ?? {};
    expect(options).toMatchObject({ model: MODEL, tools: [], settingSources: [], effort: "high" });
    const env = options?.env as Record<string, string>;
    expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe(TOKEN);
    expect(Object.keys(env).filter((name) => /KEY/.test(name))).toEqual([]);
  });

  it("asks which of an agent's own tools to call, and never gives them to Claude Code", async () => {
    const calls = [
      { tool: "look", input: { id: "D-1" } },
      { tool: "count", input: {} },
    ];
    const { asked, query } = saying({ ...answered, structured_output: { calls } });
    const tools = {
      look: tool({ description: "Opens a design.", inputSchema: z.object({ id: z.string() }) }),
      count: tool({ description: "Counts them.", inputSchema: z.object({}) }),
    };
    const messages: ModelMessage[] = [
      {
        role: "user",
        content: [
          { type: "text", text: "What's in it?" },
          { type: "file", data: new Uint8Array([1, 2]), mediaType: "image/png" },
        ],
      },
    ];
    const model = planModel({ token: TOKEN, model: MODEL, query });
    const { toolCalls } = await generateText({ model, messages, tools });
    expect(toolCalls.map((each) => [each.toolName, each.input])).toEqual([
      ["look", { id: "D-1" }],
      ["count", {}],
    ]);
    expect(asked[0]?.options.tools).toEqual([]);
    expect(asked[0]?.options.systemPrompt).toContain("- look: Opens a design.");
    const sent = [];
    for await (const each of asked[0]?.prompt as AsyncIterable<object>) sent.push(each);
    expect(sent).toMatchObject([
      { message: { content: [{ type: "text" }, { type: "image", source: { data: "AQI=" } }] } },
    ]);
  });

  it("answers in plain words when there's nothing to hand over, and stops with no token", async () => {
    const { asked, query } = saying({ ...answered, structured_output: undefined, result: "Yes." });
    const ask = (token: string) =>
      generateText({ model: planModel({ token, model: MODEL, query }), prompt: "Is it?" });
    expect((await ask(TOKEN)).text).toBe("Yes.");
    await expect(ask("")).rejects.toThrow(/no token/);
    expect(asked).toHaveLength(1);
  });

  it.each([
    ["limit is reached", { status: "rejected", resetsAt: 1_800_000_000 }],
    ["paid extra use", { status: "allowed", isUsingOverage: true }],
  ])("stops the whole run when the plan says %s", async (says, limit) => {
    const { query } = saying({ type: "rate_limit_event", rate_limit_info: limit }, answered);
    const onStopped = vi.fn();
    expect(await run(query, onStopped)).toMatchObject({ ok: false });
    expect(String(onStopped.mock.calls[0]?.[0])).toContain(says);
  });

  it("refuses an answer from another model, and never shows the token", async () => {
    const other = saying({ type: "assistant", message: { model: "claude-sonnet-5-6" } }, answered);
    expect(await run(other.query)).toMatchObject({
      ok: false,
      problem: expect.stringContaining("claude-sonnet-5-6") as string,
    });
    const failing = await run(() => {
      throw new Error(`bad ${TOKEN}`);
    });
    expect(JSON.stringify(failing)).not.toContain(TOKEN);
  });
});
