// The Security page says when an agent isn't the one that was attacked.
import { expect, it } from "vitest";
import { changedSince } from "./red-team.ts";

it("names an agent with a new version, or on another model, since the red team ran", () => {
  const tested = ["one", "two", "three", "gone"].map((name) => ({
    ...{ name, version: "1.0.0", model: "a-model" },
  }));
  const now = [
    { name: "one", version: "1.0.0", model: "a-model" },
    { name: "two", version: "1.1.0", model: "a-model" },
    { name: "three", version: "1.0.0", model: "a-model" },
  ];
  expect(changedSince(tested, { agents: { three: "b-model" } }, now)).toEqual([
    { name: "two", tested: "1.0.0 on a-model", now: "1.1.0 on a-model" },
    { name: "three", tested: "1.0.0 on a-model", now: "1.0.0 on b-model" },
  ]);
});
