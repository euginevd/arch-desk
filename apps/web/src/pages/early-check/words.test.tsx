import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { WorkRequestSummary } from "../../api";
import { StageLine } from "../../components/Stages";
import { dollarsIn, nextOf, overThree, phasesOf, picksUp, stateOf } from "./words";

/** One step in each phase, with this one under way. */
const trail = (now: number, state: "now" | "stopped" = "now") =>
  [0, 1, 2, 3].map((phase) => ({
    ...{ phase, name: `Step ${String(phase)}`, who: "Ruth", at: null },
    state: phase < now ? ("done" as const) : phase === now ? state : ("next" as const),
  }));
const at = (over: Partial<WorkRequestSummary>) =>
  phasesOf({ status: "open", result: null, trail: trail(0), ...over } as WorkRequestSummary);

it.each([
  [{ status: "open" }, "Step 1 of 8: Initiate"],
  [{ status: "sent" }, "Step 1 of 8: Initiate"],
  [{ status: "decided", result: "go-ahead", trail: trail(1) }, "Step 2 of 8: Business case"],
  [{ status: "decided", result: "go-ahead", trail: trail(3) }, "Step 4 of 8: Design"],
  [{ status: "decided", result: "go-ahead", trail: trail(4) }, "Next: Build and test"],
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

it.each([
  ["22k", 22_000],
  ["$1,500.50", 1501],
  ["1.2 million", 1_200_000],
  ["about 5", null],
  ["", null],
])("reads %s as dollars", (typed, amount) => {
  expect(dollarsIn(typed)).toBe(amount);
});

it("says who a question is with, and what's ready to be picked up", () => {
  const sent = { status: "sent", result: null, asks: "them", by: "Maeve", case: null };
  expect(nextOf(sent as WorkRequestSummary)).toBe("Waiting on Maeve to answer");
  const backed = (over: object) =>
    ({
      ...{ status: "decided", result: "go-ahead", asks: null, takes: null, designs: false },
      ...{ backs: false, case: { takes: true, writer: null, status: "open", analysts: true } },
      ...over,
    }) as WorkRequestSummary;
  expect(stateOf(backed({})).says).toBe("Ready to write");
  expect(picksUp(backed({}))).toBe(true);
  // Its sponsor could write it, but an analyst comes first.
  expect(picksUp(backed({ backs: true }))).toBe(false);
});
