import { describe, expect, it } from "vitest";
import { type LanguageModel, modelsFrom, type ModelSource } from "./model.ts";

const agent = { name: "tide-checker", version: "1.0.0", model: "first" };
const source: ModelSource = {
  options: [
    { id: "first", name: "First", provider: "one" },
    { id: "second", name: "Second", provider: "two" },
  ],
  connect: {
    one: (model) => `one/${model}` as LanguageModel,
    two: (model) => `two/${model}` as LanguageModel,
  },
  scored: () => true,
};
const pick = (over: Partial<ModelSource>) => modelsFrom({ ...source, ...over })(agent);

describe("choosing a model", () => {
  it("uses the agent's own model, then the organisation's, then the one picked for that agent", () => {
    expect(pick({})).toBe("one/first");
    expect(pick({ choice: { all: "second" } })).toBe("two/second");
    expect(pick({ choice: { all: "second", agents: { "tide-checker": "first" } } })).toBe(
      "one/first",
    );
    expect(pick({ choice: { agents: { other: "second" } } })).toBe("one/first");
  });

  it("refuses a switch to a model the agent has no score on, but never its own", () => {
    const scored = () => false;
    expect(pick({ scored })).toBe("one/first");
    expect(() => pick({ scored, choice: { all: "second" } })).toThrow(
      "tide-checker@1.0.0 has no accuracy score on Second",
    );
  });

  it("refuses a model that isn't on the list, or that nothing connects to", () => {
    expect(() => pick({ choice: { all: "third" } })).toThrow("third isn't on the list");
    expect(() => pick({ connect: {} })).toThrow("Nothing connects to one");
  });
});
