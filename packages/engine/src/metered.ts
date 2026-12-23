import { type LanguageModel, wrapLanguageModel } from "ai";

// Counts what a model uses, one call at a time. It sits on the model itself, so whatever calls the
// model is counted, and a price that depends on a prompt's length can be worked out.

/** What one call used. */
export interface ModelCall {
  /** The model as it was asked for, which is the name the price list has. */
  model: string;
  input: number;
  output: number;
}

/**
 * The same model, telling onCall what each call used. It's awaited before the answer is handed
 * on, so a call that can't be counted fails. A call that's cut off never says what it used.
 */
export function metered(
  model: LanguageModel,
  onCall: (call: ModelCall) => void | Promise<void>,
): LanguageModel {
  if (typeof model === "string") throw new Error("Give the model itself, not only its name.");
  const { modelId } = model;
  const count = async (usage: {
    inputTokens: { total: number | undefined };
    outputTokens: { total: number | undefined };
  }) => {
    const input = usage.inputTokens.total ?? 0;
    const output = usage.outputTokens.total ?? 0;
    if (input || output) await onCall({ model: modelId, input, output });
  };
  return wrapLanguageModel({
    model,
    middleware: {
      specificationVersion: "v4",
      async wrapGenerate({ doGenerate }) {
        const result = await doGenerate();
        await count(result.usage);
        return result;
      },
      async wrapStream({ doStream }) {
        const result = await doStream();
        const counted = new TransformStream<
          Awaited<ReturnType<typeof doStream>>["stream"] extends ReadableStream<infer Part>
            ? Part
            : never
        >({
          async transform(part, controller) {
            if (part.type === "finish") await count(part.usage);
            controller.enqueue(part);
          },
        });
        return { ...result, stream: result.stream.pipeThrough(counted) };
      },
    },
  });
}
