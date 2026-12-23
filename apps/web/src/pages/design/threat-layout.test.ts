import { describe, expect, it } from "vitest";
import { layOut } from "./threat-layout";

let n = 0;
const flow = (from: string, to: string, boundary: string | null = null) => ({
  ...{ id: `D${String(++n)}`, from, to, carries: "Data", boundary, quote: "" },
});
const across = (flows: Parameters<typeof layOut>[0]) =>
  layOut(flows)
    .boxes.toSorted((a, b) => a.left - b.left || a.y - b.y)
    .map((each) => each.name);

describe("the threat model's picture", () => {
  it("lines the systems up in the order data reaches them, whatever order they're listed in", () => {
    expect(across([flow("Store", "Reader"), flow("App", "Store"), flow("Reader", "Form")])).toEqual(
      ["App", "Store", "Reader", "Form"],
    );
    expect(layOut([flow("App", "Store")])).toMatchObject({ columns: 2, height: 156 });
  });

  it("draws one line for everything that moves the same way, and one system for one name", () => {
    const { boxes, lines } = layOut([flow("App", "The store", "B1"), flow("app", "Store", "B1")]);
    expect(boxes.map((each) => each.name)).toEqual(["App", "The store"]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ crosses: ["B1"], flows: [{}, {}] });
  });

  it("runs an answer that comes back, a loop and a step past a system underneath", () => {
    const { boxes, lines, height } = layOut([
      ...[flow("App", "Store"), flow("Store", "App")],
      ...[flow("Store", "Reader"), flow("App", "Reader"), flow("Reader", "Reader")],
    ]);
    expect(new Set(boxes.map((each) => each.left)).size).toBe(3);
    const under = lines.filter((each) => each.end.up);
    expect(under).toHaveLength(3);
    expect(new Set(under.map((each) => each.y)).size).toBe(3);
    for (const each of under) {
      expect(each.y).toBeGreaterThan(156);
      expect(each.y).toBeLessThan(height);
    }
  });

  it("keeps labels in the same gap apart", () => {
    const { lines } = layOut([...[flow("A", "C"), flow("A", "D"), flow("B", "C"), flow("B", "D")]]);
    const ys = lines.map((each) => each.y).sort((a, b) => a - b);
    ys.slice(1).forEach((y, i) => {
      expect(y - (ys[i] ?? 0)).toBeGreaterThanOrEqual(100);
    });
  });
});
