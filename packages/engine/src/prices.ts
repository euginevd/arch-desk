// What each model costs, in one place. The scoring, the cost of a model test and the monthly
// budget all work from here.

/** US dollars for a million tokens in and out. */
export interface Price {
  input: number;
  output: number;
  /** What a call costs once its prompt is longer than this many tokens. */
  long?: { over: number; input: number; output: number };
}

/** The day these were last checked against the provider's price list. Update both together. */
export const PRICES_CHECKED_ON = "2026-12-23";

export const PRICES: Readonly<Record<string, Price>> = {
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    long: { over: 100_000, input: 0.5, output: 2.5 },
  },
  "claude-sonnet-5-6": { input: 2, output: 10 },
  "claude-opus-5-6": { input: 4, output: 20 },
};

/**
 * What one call to a model costs, in US dollars. Null when there's no price for it, so nobody
 * takes an unknown cost for a free one.
 */
export function costOf(model: string, tokens: { input: number; output: number }): number | null {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) return null;
  const { input, output } = price.long && tokens.input > price.long.over ? price.long : price;
  return (tokens.input * input + tokens.output * output) / 1e6;
}
