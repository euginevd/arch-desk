import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LiveSystem, LiveSystems } from "../api";
import { address, at, holding, openApp } from "../test-utils/open";
import { fakeRequests, aRequest } from "../test-utils/requests";

/** A reviewer who can raise requests too. */
const ALEX = holding("named_architect", "requester");
const system = (code: string, over: Partial<LiveSystem> = {}): LiveSystem => ({
  ...{ code, name: `System ${code}`, about: null, owner: null, lifecycle: null, call: null },
  ...{ callFrom: null, nearEnd: false, ai: false, design: null, decision: null, request: null },
  dates: { planned: null, live: null, phaseOut: null, endOfLife: null },
  open: { threats: 0, exceptions: 0, conditions: 0 },
  ...over,
});
const dates = (over: Partial<LiveSystem["dates"]>) => ({ ...system("x").dates, ...over });
const decision = (state: "due" | "soon" | "later") => ({
  ...{ decisionId: "DR-1", dueOn: "2027-03-01", state },
});
const ALL = [
  system("old", {
    ...{ call: "replace", callFrom: "plan", nearEnd: true, owner: "Head of claims" },
    ...{ dates: dates({ live: "2015-01-01", endOfLife: "2027-02-01" }), lifecycle: "live" },
    open: { threats: 1, exceptions: 2, conditions: 3 },
  }),
  system("over", {
    ...{ call: "retire", callFrom: "list", nearEnd: true, ai: true, design: "D-1" },
    dates: dates({ phaseOut: "2025-06-01", endOfLife: "2026-01-01" }),
  }),
  system("new", { lifecycle: "being built", dates: dates({ planned: "2027-08-01" }) }),
  system("due", { decision: decision("due") }),
  system("soon", { decision: decision("soon") }),
  system("off", { lifecycle: "retired" }),
];

const open = (path: string, over: Partial<LiveSystems> = {}, start = vi.fn()) => {
  const data: LiveSystems = {
    ...{ systems: ALL, capabilities: [], roadmap: true, problems: [], aiInventory: null },
    ...over,
  };
  at(path);
  openApp(ALEX, {
    systems: { list: () => Promise.resolve(data) },
    requests: { ...fakeRequests(aRequest()), start },
  });
};
const row = async (name: string) =>
  within((await screen.findByRole("rowheader", { name: new RegExp(name) })).closest("tr") as never);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-27T00:00:00"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("says when each system ends, what's open on it and what to do", async () => {
  open("systems", {
    problems: ["systems.md has no table."],
    aiInventory: "https://example.org/ai",
  });
  const old = await row("System old");
  expect(old.getByText("Ends within a year")).toBeVisible();
  expect(old.getByText("1 threat, 2 exceptions, 3 conditions")).toBeVisible();
  expect((await row("System over")).getByText("Support has ended")).toBeVisible();
  expect((await row("System due")).getByText("Decision to check")).toBeVisible();
  expect((await row("System soon")).getByText(/^Check on/)).toBeVisible();
  expect((await row("System off")).getByText("Switched off")).toBeVisible();
  expect((await row("System new")).getByText("Nothing due")).toBeVisible();
  expect(screen.getByText(/systems.md has no table/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Open the AI inventory" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Export AI systems" })).toBeVisible();
});

it("turns a system near its end into a request", async () => {
  const start = vi.fn(() => Promise.resolve("R-1"));
  open("systems", {}, start);
  await userEvent.click(
    await screen.findByRole("button", { name: "Raise a request to replace System old" }),
  );
  expect(start).toHaveBeenCalledWith(expect.stringMatching(/^Replace System old \(old\)\. Its/));
  await waitFor(() => {
    expect(address()).toContain("early-checks/R-1");
  });
});

it("maps what each system is for", async () => {
  const capability = { company: "Insurance", current: "Basic", target: "Strong" };
  open("systems/capabilities", {
    capabilities: [
      {
        ...{ ...capability, name: "Claims" },
        systems: [
          { name: "System old", code: "old" },
          { name: "By hand", code: null },
        ],
      },
      { ...capability, name: "Quotes", current: "Strong", systems: [] },
    ],
  });
  const company = await screen.findByRole("region", { name: "Insurance" });
  expect(within(company).getByText("Basic, heading for Strong")).toBeVisible();
  expect(within(company).getByText("Strong, and staying there")).toBeVisible();
  expect(within(company).getByText("2 systems do this")).toBeVisible();
  expect(within(company).getByText("No system yet")).toBeVisible();
});

it("puts each date in the half year it falls in", async () => {
  open("systems/roadmap");
  const at2027 = await screen.findByRole("region", { name: "First half of 2027" });
  expect(within(at2027).getByText("System old")).toBeVisible();
  expect(within(at2027).getByText(/^Support ends/)).toBeVisible();
  const later = screen.getByRole("region", { name: "Second half of 2027" });
  expect(within(later).getByText(/^Goes live/)).toBeVisible();
  const now = screen.getByRole("region", { name: "Being built now" });
  expect(within(now).getByText("System new")).toBeVisible();
});

it.each([
  ["systems", "No systems yet."],
  ["systems/capabilities", "No capability map yet."],
  ["systems/roadmap", "Nothing has a date in the next two years."],
])("says how to fill %s when it's empty", async (path, says) => {
  open(path, { systems: [], roadmap: false });
  expect(await screen.findByText(says)).toBeVisible();
});
