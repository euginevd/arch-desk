import { generateText, streamText } from "ai";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { metered, type ModelCall } from "./metered.ts";
import { MODELS } from "./model.ts";
import { costOf, PRICES } from "./prices.ts";

const usage = {
  inputTokens: { total: 900, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 100, text: undefined, reasoning: undefined },
};
const finishReason = { unified: "stop" as const, raw: undefined };
const model = () =>
  new MockLanguageModelV4({
    modelId: "a-model",
    doGenerate: () =>
      Promise.resolve({
        content: [{ type: "text", text: "Hi" }],
        finishReason,
        usage,
        warnings: [],
      }),
    doStream: () =>
      Promise.resolve({
        stream: convertArrayToReadableStream([
          { type: "stream-start", warnings: [] },
          { type: "finish", finishReason, usage },
        ]),
      }),
  });

describe("counting what a model uses", () => {
  it("counts each call, streamed or not, before its answer is handed on", async () => {
    const calls: ModelCall[] = [];
    const counted = metered(model(), async (call) => {
      await Promise.resolve();
      calls.push(call);
    });
    await generateText({ model: counted, prompt: "Hello" });
    await streamText({ model: counted, prompt: "Hello" }).finalStep;
    const one = { model: "a-model", input: 900, output: 100 };
    expect(calls).toEqual([one, one]);
  });

  it("fails a call that can't be counted", async () => {
    const counted = metered(model(), () => Promise.reject(new Error("Not saved.")));
    await expect(generateText({ model: counted, prompt: "Hello" })).rejects.toThrow("Not saved.");
  });
});

describe("what a call costs", () => {
  it("has a price for every model on the list", () => {
    for (const { id } of MODELS) expect(PRICES[id], id).toBeDefined();
  });

  it("charges more for a long prompt, where the price list does", () => {
    const at = (input: number) => costOf("claude-haiku-5-5", { input, output: 1000 });
    expect(at(100_000)).toBeCloseTo(0.0105, 10);
    expect(at(100_001)).toBeCloseTo(0.0525005, 10);
    expect(costOf("claude-opus-5-6", { input: 1e6, output: 1e6 })).toBe(24);
  });

  it("never calls an unknown model free", () => {
    expect(costOf("another", { input: 1, output: 1 })).toBeNull();
    expect(costOf("toString", { input: 1, output: 1 })).toBeNull();
  });
});
