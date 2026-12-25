// What a review records about how it was tested has to stay true: a changed test needs a new
// version, and every analyst is one that was released.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import agents from "../agents.lock.json" with { type: "json" };
import locked from "../tests.lock.json" with { type: "json" };
import { METHOD, methodView } from "./method.ts";
import { ANALYSTS, theAnalysts } from "./team.ts";
import { TESTS_VERSION } from "./tests.ts";

describe("the fixed tests", () => {
  it("have a new version whenever they change", () => {
    const source = readFileSync(new URL("./tests.ts", import.meta.url), "utf8");
    const mark = createHash("sha256").update(source.replaceAll("\r\n", "\n")).digest("hex");
    // They changed? Bump TESTS_VERSION, then add its line to tests.lock.json. Never edit an old one.
    expect((locked as Record<string, string>)[TESTS_VERSION]).toBe(mark);
  });
});

describe("the three analysts", () => {
  it("are all released, at the version the review records", () => {
    expect(Object.keys(agents).toSorted()).toEqual([...ANALYSTS].toSorted());
    for (const { name, version } of theAnalysts()) {
      expect(Object.keys(agents[name as keyof typeof agents]), name).toContain(version);
    }
  });

  it("are shown with no accuracy score, because none has been run", () => {
    const view = methodView();
    expect(view.version).toBe(METHOD.changelog[0]?.version);
    expect(view.cards.map((each) => [each.id, each.evals])).toEqual(
      ANALYSTS.map((name) => [name, null]),
    );
  });
});
