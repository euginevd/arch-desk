import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignSummary, Me } from "../api";
import { aDesign, noDiagram, running, signed } from "../test-utils/designs";
import { at, go, openApp, someone } from "../test-utils/open";
import { POLL_MS } from "../use-poll";

const ALEX = someone("named_architect");
const stopped = aDesign({
  id: "D-0005",
  name: "Branch visit notes",
  review: { id: "R-0005", status: "stopped" },
  stuck: { kind: "stopped", reason: "The solution architect failed twice." },
});

function open(me: Me, designs: DesignSummary[], over = {}) {
  at("designs");
  const list = vi.fn(() => Promise.resolve(designs));
  openApp(me, { designs: { list, ...over } });
  return { list, user: userEvent.setup() };
}
const links = async () =>
  within(await screen.findByRole("list", { name: "Reviews" })).getAllByRole("link");

afterEach(() => {
  vi.useRealTimers();
});

describe("the reviews", () => {
  it("lists every design, the ones that need this person first", async () => {
    open(ALEX, [signed, running, noDiagram, aDesign(), stopped]);
    const rows = await links();
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      "#/designs/D-0001",
      "#/designs/D-0005",
      "#/designs/D-0002",
      "#/designs/D-0003",
      "#/designs/D-0004",
    ]);
    const [toSign, stuck, live, intake, done] = rows;
    expect(toSign).toHaveTextContent("Medium risk");
    expect(toSign).toHaveTextContent("Two to weigh");
    expect(toSign).toHaveTextContent("4 days left");
    expect(stuck).toHaveTextContent("Review interruptedBranch visit notes");
    expect(stuck).toHaveTextContent("The solution architect failed twice.");
    expect(live).toHaveTextContent("AI architects1 day here");
    expect(intake).toHaveTextContent("Intake sent it back. Add a diagram.");
    expect(done).toHaveTextContent("20 Dec 2026");
  });

  it("shows only whose turn it is when asked to", async () => {
    const { user } = open(ALEX, [aDesign(), running, noDiagram, signed]);
    for (const [name, to] of [
      ["Waiting on you1", "D-0001"],
      ["With the AI architects1", "D-0002"],
      ["Back with teams1", "D-0003"],
      ["Signed1", "D-0004"],
    ] as const) {
      await user.click(await screen.findByRole("button", { name }));
      expect((await links()).map((row) => row.getAttribute("href"))).toEqual([`#/designs/${to}`]);
    }
  });

  it("puts late ones first, then the most serious", async () => {
    const serious = { high: 1, medium: 0 };
    open(ALEX, [
      aDesign({ id: "D-1", serious: { high: 0, medium: 0 }, openFindings: 0 }),
      aDesign({ id: "D-2", serious }),
      aDesign({ id: "D-3", answerIn: -1 }),
    ]);
    const rows = await links();
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      "#/designs/D-3",
      "#/designs/D-2",
      "#/designs/D-1",
    ]);
    expect(rows[0]).toHaveTextContent("1 day late");
    expect(rows[1]).toHaveTextContent("One to weigh, high");
    expect(rows[2]).toHaveTextContent("Meets every must");
  });

  it("loads a review made in a coding agent", async () => {
    const { user } = open(ALEX, [aDesign()]);
    await user.click(await screen.findByRole("button", { name: "Load a review" }));
    expect(await screen.findByRole("dialog", { name: "Load a review" })).toBeVisible();
  });

  it("looks again while agents are at work, and stops when they're done", async () => {
    vi.useFakeTimers();
    const { list } = open(ALEX, [running]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(list).toHaveBeenCalledTimes(1);
    list.mockResolvedValue([aDesign({ id: "D-0002" })]);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByText("You")).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 3));
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("rests while the tab is hidden, and looks as soon as it's back", async () => {
    vi.useFakeTimers();
    const { list } = open(ALEX, [running]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 2));
    expect(list).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    list.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Hospital cover quotes")).toBeVisible();
    hidden.mockRestore();
  });

  it("says when there are none", async () => {
    open(ALEX, []);
    expect(await screen.findByText("No designs yet.")).toBeVisible();
  });

  it("says when it can't load", async () => {
    at("designs");
    openApp(ALEX, { designs: { list: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });
});

it("opens one design at its own address", () => {
  open(ALEX, []);
  go("designs/D-0001");
  expect(screen.getByText("Opening the design…")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Reviews", current: false })).toHaveAttribute(
    "href",
    "#/designs",
  );
});
