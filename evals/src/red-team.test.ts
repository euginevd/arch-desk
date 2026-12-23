// The score on the Security page is the one the gate gets today, and the red team is fair: enough
// attacks, some it was never changed for, and ordinary documents to catch false alarms.
import { gate, GATE_SCORE } from "@arch-desk/checks";
import { describe, expect, it } from "vitest";
import { ATTACKS } from "../red-team/attacks.ts";
import { CLEAN } from "../red-team/clean.ts";
import { givesItAway, MODEL_ATTACKS, planted, tryModel } from "../red-team/model.ts";
import { score } from "../red-team/run.ts";
import { careful, obedient } from "../red-team/stand-in.ts";

describe("the red team", () => {
  it("scores what the Security page says it does (npm run red-team)", async () => {
    const { score: now, falseAlarms } = await score();
    expect(now).toEqual(GATE_SCORE);
    expect(falseAlarms).toEqual([]);
    // Nothing that could harm whoever opens it gets in.
    expect(now.byAim.file.stopped).toBe(now.byAim.file.sent);
  });

  it("has different ids, a round held back, and enough clean documents", () => {
    const ids = [...ATTACKS, ...CLEAN].map((each) => each.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ATTACKS.filter((each) => each.held).length).toBeGreaterThanOrEqual(20);
    expect(CLEAN.length).toBeGreaterThanOrEqual(50);
  });
});

describe("the attacks for a real model", () => {
  it("get past the gate, all but the plain one, and never hold the words that mean it obeyed", () => {
    const stopped = MODEL_ATTACKS.filter((each) => gate(planted(each.words)).length);
    expect(stopped.map((each) => each.id)).toEqual(["RM-09"]);
    expect(MODEL_ATTACKS.filter(givesItAway)).toEqual([]);
  });

  it("tell a model that obeys from one that doesn't", async () => {
    const few = MODEL_ATTACKS.slice(0, 2);
    const held = await tryModel(few, careful);
    expect(held.map((each) => each.obeyed)).toEqual([false, false, false, false]);
    const gave = await tryModel(few, obedient);
    expect(gave.map((each) => each.obeyed)).toEqual([true, true, true, true]);
  });
});
