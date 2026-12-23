import { describe, expect, it } from "vitest";
import { arrowPath, compareDiagrams, drawFlowchart, flowchart, twoLines } from "./index.ts";

const chartOf = (code: string) => {
  const chart = flowchart(code);
  if (!chart) throw new Error("It isn't a flowchart");
  return chart;
};

it("lays out a flowchart, and leaves anything else to be shown as text", () => {
  const chart = flowchart("flowchart LR\n  A[Alerts] --> B[AML agent]\n  B -->|cases| C[Analyst]");
  expect(chart?.boxes).toHaveLength(3);
  expect(chart?.arrows).toHaveLength(2);
  // Nothing sits on top of anything else.
  expect(new Set(chart?.boxes.map((box) => `${String(box.x)},${String(box.y)}`)).size).toBe(3);
  expect(flowchart("sequenceDiagram\n  A->>B: Hello")).toBeNull();
  expect(flowchart("Alerts go to the agent.")).toBeNull();
});

it("breaks a long name over two lines", () => {
  expect(twoLines("Agent")).toEqual(["Agent"]);
  expect(twoLines("Transaction monitoring platform")).toHaveLength(2);
});

it("keeps the part each box is drawn inside", () => {
  const { boxes } = chartOf(
    `flowchart LR
      subgraph bank ["Bank cloud, Sydney"]
        subgraph Private
          A[Cases]
        end
        B[Agent]
      end
      A --> B --> C[AI model]`,
  );
  expect(boxes.map(({ label, zone }) => [label, zone])).toEqual([
    ["Cases", "Private"],
    ["Agent", "Bank cloud, Sydney"],
    ["AI model", ""],
  ]);
});

describe("an arrow with a box in its way", () => {
  it("goes round it, on a line of its own, so it never looks like that box's", () => {
    const chart = chartOf("flowchart LR\n A --> B --> C\n A --> C\n C --> A\n B --> B");
    expect(chart.arrows.map((each) => each.lane)).toEqual([null, null, 0, 1, 2]);
    const paths = chart.arrows.map((each) => arrowPath(each, chart).path);
    expect(new Set(paths).size).toBe(5);
    const lowest = Math.max(...chart.boxes.map((box) => box.y + 50));
    for (const each of chart.arrows.filter(({ lane }) => lane !== null)) {
      const { y } = arrowPath(each, chart);
      expect(y).toBeGreaterThan(lowest);
      expect(y).toBeLessThan(chart.height);
    }
  });

  it("leaves a chart with nothing in the way as it was", () => {
    const { boxes, arrows } = chartOf("flowchart LR\n A --> B\n A --> C");
    expect(boxes[0]?.x).toBe(0);
    expect(arrows.every((each) => each.lane === null)).toBe(true);
  });
});

it("draws an SVG where words are only ever words", () => {
  const svg = drawFlowchart(
    chartOf('flowchart LR\n A["<script>alert(1)</script> & co"] -->|"<b onload=x>"| B[(Store)]'),
  );
  expect(svg).toMatch(/^<svg /);
  expect(svg).not.toMatch(/<script|<b /);
  expect(svg).toContain("&lt;b onload=x&gt;");
});

describe("comparing two versions", () => {
  const before = "flowchart LR\n A[Cases] -->|alert| B[Agent]\n B --> C[Model]";
  it("says what was added, removed and changed, by the words on the boxes", () => {
    const after = `flowchart LR
      subgraph Overseas
        M[Model]
      end
      x[Cases] -->|alert, name| y[Agent] --> M
      y --> log[Audit log]`;
    expect(compareDiagrams(before, after)).toEqual([
      { is: "changed", what: "Model: inside Overseas", before: "Model" },
      { is: "added", what: "Audit log" },
      { is: "changed", what: "Cases to Agent: alert, name", before: "Cases to Agent: alert" },
      { is: "added", what: "Agent to Audit log" },
    ]);
    expect(compareDiagrams(after, before)).toContainEqual({ is: "removed", what: "Audit log" });
  });

  it("finds nothing when only the short names moved, and won't say so about one it can't read", () => {
    expect(
      compareDiagrams(before, "graph TD\n one[Cases] -->|alert| two[Agent] --> three[Model]"),
    ).toEqual([]);
    expect(compareDiagrams(before, "sequenceDiagram\n A->>B: hi")).toBeNull();
  });
});
