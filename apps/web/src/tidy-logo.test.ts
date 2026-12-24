import { expect, it } from "vitest";
import { inside } from "./tidy-logo";

/** A picture of one letter a pixel: W white, B black, and a dot for see-through. */
function picture(...rows: string[]) {
  const pixels = { W: [255, 255, 255, 255], B: [0, 0, 0, 255], ".": [0, 0, 0, 0] };
  const data = rows.flatMap((row) =>
    Array.from(row).flatMap((each) => pixels[each as keyof typeof pixels]),
  );
  return inside(new Uint8ClampedArray(data), rows[0]?.length ?? 0, rows.length);
}

it("trims the empty edges of a logo, see-through or one colour, and nothing inside it", () => {
  expect(picture("....", ".BW.", "....")).toEqual({ x: 1, y: 1, width: 2, height: 1 });
  expect(picture("WWWWW", "WBWBW", "WWWWW")).toEqual({ x: 1, y: 1, width: 3, height: 1 });
  expect(picture("BW", "WB")).toEqual({ x: 0, y: 0, width: 2, height: 2 });
  expect(picture("WW", "WW")).toEqual({ x: 0, y: 0, width: 2, height: 2 });
});
