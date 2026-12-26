// The enterprise reviewer with the organisation's list of systems, and without it (ARC-47).
import { createHash } from "node:crypto";
import type { Rule, System } from "@arch-desk/schemas";
import { describe, expect, it } from "vitest";
import { architect, othersThan, reviewPart, systemsText } from "./index.ts";
import { answering, found, type Given, handedIn, nothingWrong, ruleIds } from "./testing.ts";

const reuse: Rule = {
  id: "PRI-901",
  name: "Reuse before new",
  owner: "Head of architecture",
  type: "principle",
  strength: "should",
  text: "Use what exists before you build.",
  why: "Two of anything cost twice.",
  passes: "The design uses the shared service.",
  fails: "The design builds its own.",
  forProject: null,
  path: "principles/pri-901.md",
};
const part = (heading: string, text: string) => ({ heading, text });
const parts = {
  summary: part("Summary", "A new store keeps every boat's papers."),
  diagram: part("Diagram", "The app writes to the store."),
  data: part("Data", "Boat papers."),
  systems: part("Systems", "The mooring app and its own document store."),
};
const design = {
  id: "D-0009",
  name: "Boat papers",
  version: 1,
  parts,
  text: Object.values(parts)
    .map((each) => `## ${each.heading}\n\n${each.text}`)
    .join("\n\n"),
};
const system = (over: Partial<System>): System => ({
  code: "DOC",
  name: "Document store",
  company: "Harbour Co",
  owner: "Head of records",
  lifecycle: "in use",
  runsOn: null,
  dataClass: null,
  recoveryTier: null,
  yearlyCost: 98_765,
  endOfLife: null,
  ...{ planned: null, live: null, phaseOut: null, plan: null },
  about: "Keeps every document,\nfor every team.",
  design: null,
  path: "systems/documents.md",
  ...over,
});

/** Runs the agent with a stand-in, and gives back what it was handed and what it answered. */
async function review(systems?: readonly System[]) {
  const seen: Given[] = [];
  const run = await reviewPart({
    agent: architect("enterprise-architect", "1.1.0"),
    name: "enterprise-architect",
    design,
    rules: [reuse],
    focus: "Look at what's new.",
    systems,
    model: answering((given) => {
      seen.push(given);
      // It finds the double-up only when it's really been given the other store.
      const other = /^(\w+): Document store/m.exec(given.part("known-systems"))?.[1];
      return handedIn(
        other
          ? found({
              title: "A second document store",
              rule: reuse.id,
              where: "Systems",
              evidence: { kind: "quoted", quote: "its own document store" },
              level: "medium",
              why: `${other}, the Document store, already does this.`,
              fix: `Use ${other}, or say what it can't do.`,
            })
          : nothingWrong,
        ruleIds(given),
      );
    }),
  });
  const given = seen.at(-1);
  if (!run.ok || !given) throw new Error("The stand-in didn't answer");
  return { answer: run.answer, given };
}
/** Everything the model was sent, without the mark that's new each time. */
const sent = ({ system: words, prompt }: Given) =>
  createHash("sha256")
    .update(`${words}\n${prompt}`.replace(/data-[0-9a-f]{12}/g, "data-x"))
    .digest("hex");

describe("the enterprise reviewer", () => {
  it("gets byte for byte what it was scored on when there's no list", async () => {
    // Worked out from the code before the list came in. If it changes, 1.1.0's score is no longer its.
    const scored = "b53c83ea808e4a513d3f98124e14e7fc5f7dc7b2ba2f86bf6d95e81a8d48ba1a";
    expect(sent((await review()).given)).toBe(scored);
    expect(sent((await review([])).given)).toBe(scored);
    // A list with only this design in it is no list.
    expect(sent((await review([system({ code: design.id, path: null })])).given)).toBe(scored);
  });

  it("catches a design that doubles up on a system in the list", async () => {
    expect((await review()).answer.findings).toEqual([]);
    const { answer, given } = await review([system({})]);
    expect(answer.findings).toMatchObject([
      { rule: "PRI-901", why: expect.stringContaining("DOC") as string },
    ]);
    expect(given.system).toContain("Also check the list of systems");
    expect(given.prompt.match(/name="known-systems"/g)).toHaveLength(1);
  });

  it("reads what each system does, and none of its costs", () => {
    const text = systemsText([system({}), system({ code: "OLD", about: null, path: null })]);
    expect(text).toBe(
      "DOC: Document store (Harbour Co, in use). Keeps every document, for every team.\n" +
        "OLD: Document store (Harbour Co, in use, a design signed in arch-desk). It doesn't say what this does.",
    );
    expect(systemsText([system({ about: "x".repeat(4000) })]).length).toBeLessThan(400);
  });

  it("never counts a design as a copy of itself", () => {
    const own = [system({ code: "D-0009" }), system({ code: "BP", design: "D-0009" })];
    expect(othersThan("D-0009", [...own, system({})]).map((each) => each.code)).toEqual(["DOC"]);
  });
});
