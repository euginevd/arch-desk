import { runAgent } from "@arch-desk/engine";
import { architect } from "@arch-desk/architecture";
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
