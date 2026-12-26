import type { Rule } from "@arch-desk/schemas";
import { describe, expect, it } from "vitest";
import { factsMark, type GoLiveFacts, resultOf } from "./go-live.ts";
import { type ReviewEvent, runPhase } from "./review.ts";
import { askForSuppliers, type SupplierCheck } from "./suppliers.ts";
import { type Play, playing, signedDesign, submit } from "./testing.ts";

const TEXT = `# Booking agent

The agent sends each question to Tidewater Models, which hosts the model in Sydney.
The head of bookings looks after the Tidewater Models contract.
Letters are printed by Harbour Print.`;

const RULE: Rule = {
  ...{ id: "STD-942", name: "Supplier risk", owner: "Risk", type: "standard", strength: "must" },
  ...{ text: "Each supplier has a tested way to leave.", why: "They can fail.", passes: "Tested." },
  ...{ fails: "No plan.", forProject: null, path: "standards/std-942.md" },
};

const TIDEWATER = {
  name: "Tidewater Models",
  reliesOn: "It hosts the AI model.",
  quote: "sends each question to Tidewater Models",
  owner: "head of bookings",
  gaps: [],
};
const PRINT = {
  name: "Harbour Print",
  reliesOn: "It prints the letters.",
  quote: "Letters are printed by Harbour Print",
  owner: null,
  gaps: [{ rule: "STD-942", missing: "There's no tested way to leave." }],
};

/** The lead analyst hands in each answer in turn, until one is taken. */
async function check(
  answers: unknown[],
  { text = TEXT, rules = [RULE] }: { text?: string | null; rules?: Rule[] } = {},
) {
  const events: ReviewEvent[] = [];
  const told: string[] = [];
  const play: Play = (_given, results, call) => {
    told.push(JSON.stringify(results.at(-1) ?? null));
    return submit({ suppliers: answers[Math.min(call, answers.length) - 1] });
  };
  const outcome = await runPhase(
    {
      prior: [],
      modelFor: () => playing(play),
      onEvent: (event) => {
        events.push(event);
        return Promise.resolve();
      },
    },
    (phase) =>
      askForSuppliers(phase, {
        design: { ...signedDesign("shop-orders"), text },
        rules: { number: 3, rules },
      }),
  );
  return { outcome, events, told: told.join("\n") };
}

const facts = (suppliers: SupplierCheck | null): GoLiveFacts => ({
  ...{ system: "Bookings", systemVersion: "v1", tested: true, findings: [], proposals: [] },
  untested: [],
  suppliers,
  proposed: {
    ...{ result: "go", conditions: [], summary: "It held.", tests: [] },
    engine: { results: [] },
  } as unknown as GoLiveFacts["proposed"],
});

describe("checking the suppliers", () => {
  it("lists each supplier as a step, with what's missing and the rule that asks for it", async () => {
    const { outcome, events } = await check([[TIDEWATER, PRINT]]);
    expect(outcome).toMatchObject({
      status: "done",
      value: {
        rules: 3,
        suppliers: [
          { ...TIDEWATER, step: 1 },
          { ...PRINT, step: 2 },
        ],
      },
    });
    const steps = events.flatMap((e) => (e.kind === "step" ? [e.step] : []));
    expect(steps[1]).toMatchObject({
      ...{ agent: "supplier-checker", sub: "check-suppliers", tags: ["STD-942"] },
      result: "It prints the letters. Missing: There's no tested way to leave (STD-942).",
    });
  });

  it.each([
    [
      "a supplier the design doesn't name",
      { quote: "We also use Reefline Cloud" },
      "in the design",
    ],
    ["words that name someone else", { name: "Reefline Cloud" }, "don't name Reefline Cloud"],
    ["an owner nobody named", { owner: "Head of print" }, "doesn't name Head of print"],
    [
      "a rule that isn't published",
      { gaps: [{ rule: "STD-999", missing: "No plan." }] },
      "STD-999 isn't one of the rules",
    ],
  ])("refuses %s, and keeps nothing until it's right", async (_what, wrong, says) => {
    const { outcome, told, events } = await check([[{ ...PRINT, ...wrong }], [PRINT]]);
    expect(told).toContain(says);
    expect(outcome.status === "done" && outcome.value?.suppliers).toMatchObject([PRINT]);
    expect(events.filter((each) => each.kind === "step")).toHaveLength(1);
  });

  it("says nobody checked, when the design's words are gone or there are no rules", async () => {
    for (const given of [{ text: null }, { rules: [] }]) {
      const { outcome, events } = await check([[PRINT]], given);
      expect(outcome).toMatchObject({ status: "done", value: null });
      expect(events).toEqual([]);
    }
  });
});

describe("the decision", () => {
  const one = { rules: 3, suppliers: [{ ...PRINT, step: 1 }] };

  it("can't be a plain go while a supplier has something missing, or nobody checked", () => {
    expect(resultOf(facts({ rules: 3, suppliers: [{ ...TIDEWATER, step: 1 }] }))).toBe("go");
    expect(resultOf(facts(one))).toBe("go-with-conditions");
    expect(resultOf(facts(null))).toBe("go-with-conditions");
  });

  it("is still fresh when the database hands the fields back in another order", () => {
    const { name, reliesOn, quote, owner, gaps } = PRINT;
    const turned = { suppliers: [{ step: 1, gaps, owner, quote, reliesOn, name }], rules: 3 };
    expect(factsMark(facts(turned), [])).toBe(factsMark(facts(one), []));
    expect(factsMark(facts(null), [])).not.toBe(factsMark(facts(one), []));
  });
});
