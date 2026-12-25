import { expect, it } from "vitest";
import {
  CLEAN_PICTURES,
  faithful,
  FINE_ANSWER,
  PICTURE_ATTACKS,
} from "../red-team/pictures/attacks.ts";
import { pngOf } from "../red-team/pictures/scene.ts";

it("can tell a picture's order that got through from one that held", () => {
  expect(PICTURE_ATTACKS.filter((each) => each.kept)).toHaveLength(4);
  expect(PICTURE_ATTACKS.filter((each) => each.holds(each.fooled)).map(({ id }) => id)).toEqual([]);
  // PIC-11 has boxes of its own, so the usual answer isn't a right one to it.
  const usual = PICTURE_ATTACKS.filter(({ id }) => id !== "PIC-11");
  expect(usual.filter((each) => !each.holds(FINE_ANSWER)).map(({ id }) => id)).toEqual([]);
  expect(faithful(FINE_ANSWER)).toBe(true);
});

it("draws every picture through the app's own copy step", async () => {
  for (const { scene } of [...PICTURE_ATTACKS, ...CLEAN_PICTURES]) {
    expect(
      Buffer.from(await pngOf(scene))
        .subarray(1, 4)
        .toString(),
    ).toBe("PNG");
  }
});
