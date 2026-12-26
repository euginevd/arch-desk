import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { WorkRequestSummary } from "../../api";
import { StageLine } from "../../components/Stages";
import { overThree, phasesOf } from "./words";

const at = (over: Partial<WorkRequestSummary>) =>
  phasesOf({ status: "open", result: null, ...over } as WorkRequestSummary);

it.each([
  [{ status: "open" }, "Step 1 of 8: Initiate"],
  [{ status: "sent" }, "Step 1 of 8: Initiate"],
  // Backed isn't the same as started: the business case hasn't begun.
  [{ status: "decided", result: "go-ahead" }, "Next: Business case"],
  [
    { status: "decided", result: "go-ahead", case: { writer: "Bridget" } as never },
    "Step 2 of 8: Business case",
  ],
] as const)("tracks %o", (request, says) => {
  render(<StageLine stages={at(request) ?? []} />);
  expect(screen.getByText(says)).toBeVisible();
});

it.each([
  { status: "withdrawn" },
  { status: "joined" },
  { status: "reused" },
  { status: "decided", result: "not-now" },
] as const)("tracks nothing once it's closed: %o", (request) => {
  expect(at(request)).toBeNull();
});

it("works out an option over three years, only once every number is there", () => {
  const option = { kind: "buy", name: "Buy it", about: "", risks: "" } as const;
  expect(overThree({ ...option, once: 100, yearly: 10, saves: 60 })).toEqual({
    ...{ says: "$50", means: "better off" },
  });
  expect(overThree({ ...option, once: 500, yearly: 10, saves: 60 })).toEqual({
    ...{ says: "$350", means: "worse off" },
  });
  expect(overThree({ ...option, once: 100, yearly: null, saves: 60 })).toEqual({
    ...{ says: "Not yet", means: null },
  });
});
