import { describe, expect, it } from "vitest";
import { ASKS, earlyCheck, KINDS, type Kind } from "./early-check.ts";

const NOTHING = { past: [], systems: [], pages: [], rules: [] };
const pathOf = (kind: Kind, answers: Parameters<typeof earlyCheck>[1], words = "A pipe") =>
  earlyCheck({ words, kind }, answers, NOTHING).path;

describe("what was asked before, and the size", () => {
  const words = "A tool that finds weak settings across our cloud accounts";
  const past = (id: string, text: string) => ({
    ...{ id, kind: "tool" as const, by: "Lee", at: "2027-03-01T00:00:00.000Z" },
    ...{ outcome: "not-now" as const, words: text },
  });
  it("shows an earlier request like it, without what it said", () => {
    const known = {
      ...NOTHING,
      past: [
        past("R-0001", "Something to check weak settings in cloud accounts"),
        past("R-0002", "Let customers freeze a lost card, and reopen accounts"),
      ],
    };
    const { duplicates } = earlyCheck({ words, kind: "tool" }, {}, known);
    expect(duplicates).toEqual([
      {
        ...{ id: "R-0001", kind: "tool", by: "Lee", at: "2027-03-01T00:00:00.000Z" },
        ...{ outcome: "not-now", because: ["weak", "settings", "cloud", "accounts"] },
      },
    ]);
  });

  it("sizes it by the cost and who'd rely on it", () => {
    const size = (cost: "under-50k" | "over-500k" | "unknown", reliedOnBy: "team" | "customers") =>
      pathOf("new", { cost, reliedOnBy, data: "none" })?.size;
    expect(size("under-50k", "team")).toBe("small");
    expect(size("unknown", "team")).toBe("medium");
    expect(size("under-50k", "customers")).toBe("large");
    expect(size("over-500k", "team")).toBe("large");
  });
});

describe("the early architecture check, for each kind of request", () => {
  it("asks three questions, and works out the path once they're answered", () => {
    for (const kind of KINDS) {
      expect(ASKS[kind], kind).toHaveLength(3);
      expect(pathOf(kind, { cost: "under-50k" }), kind).toBeNull();
    }
    const small = { cost: "under-50k", reliedOnBy: "team" } as const;
    expect(pathOf("new", { ...small, data: "none" })?.review).toBe("light");
    // An upgrade isn't asked about data, so it doesn't wait for it.
    expect(pathOf("upgrade", { ...small, change: "version" })?.review).toBe("light");
    expect(pathOf("upgrade", { ...small, data: "none" })).toBeNull();
  });

  it("gives an upgrade a full review when it moves, or holds more", () => {
    const small = { cost: "under-50k", reliedOnBy: "team" } as const;
    for (const change of ["data", "place", "unknown"] as const) {
      expect(pathOf("upgrade", { ...small, change })?.review, change).toBe("full");
    }
  });

  it("has a new vendor checked before anything is signed", () => {
    const tool = { cost: "under-50k", data: "none" } as const;
    const who = (vendor: "known" | "new") =>
      pathOf("tool", { ...tool, vendor })?.steps.map((each) => each.who);
    expect(who("new")).toContain("Whoever checks new vendors");
    expect(who("known")).not.toContain("Whoever checks new vendors");
    expect(pathOf("tool", { ...tool, vendor: "new" })?.review).toBe("full");
  });
});
