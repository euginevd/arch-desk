import { expect, it } from "vitest";
import { flowchart, twoLines } from "./chart-layout";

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
