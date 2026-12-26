import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { WorkRequestSummary } from "../../api";
import { StageLine } from "../../components/Stages";
import { phasesOf } from "./words";

const at = (over: Partial<WorkRequestSummary>) =>
  phasesOf({ status: "open", result: null, ...over } as WorkRequestSummary);

it.each([
  [{ status: "open" }, "Step 1 of 8: Initiate"],
  [{ status: "sent" }, "Step 1 of 8: Initiate"],
  // Backed isn't the same as started: the business case hasn't begun.
  [{ status: "decided", result: "go-ahead" }, "Next: Business case"],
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
