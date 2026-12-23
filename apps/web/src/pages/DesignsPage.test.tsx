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
const column = async (name: string) => within(await screen.findByRole("region", { name }));

afterEach(() => {
  vi.useRealTimers();
});

describe("the board", () => {
  it("puts each design in its stage, with who has it and for how long", async () => {
    open(ALEX, [aDesign(), running, noDiagram, signed, stopped]);
    const intake = (await column("Intake 1")).getByRole("link");
    expect(intake).toHaveAttribute("href", "#/designs/D-0003");
    expect(intake).toHaveTextContent("Intake sent it back. Add a diagram.");
    expect(intake).toHaveTextContent("Claims");
    expect(intake).toHaveTextContent("Stuck 3 days");
    const [toSign, live, stuck] = (await column("Architecture 3")).getAllByRole("link");
    expect(toSign).toHaveTextContent("Sign2 open findings");
    expect(toSign).toHaveTextContent("YouToday");
    expect(live).toHaveTextContent("Live");
    expect(live).toHaveTextContent("AI architects1 day here");
    expect(stuck).toHaveTextContent("Stopped");
    expect(stuck).toHaveTextContent("Stuck today");
    expect(screen.queryByRole("region", { name: /Testing/ })).toBeNull();
    expect((await column("Signed 1")).getByRole("link")).toHaveTextContent("Signed 20 Dec 2026");
  });

  it("shows the testing column only when it's switched on and something is in it", async () => {
    const testing = aDesign({ id: "D-9", name: "In testing", column: "testing" });
    open(ALEX, [testing]);
    expect((await column("Testing 1")).getByText("In testing")).toBeVisible();
  });

  it("has no testing column when that team is off", async () => {
    open({ ...ALEX, features: ["architecture-team"] }, [aDesign({ column: "testing" }), signed]);
    await column("Signed 1");
    expect(screen.queryByRole("region", { name: /Testing/ })).toBeNull();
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
  expect(screen.getByRole("link", { name: "Back to designs" })).toHaveAttribute(
    "href",
    "#/designs",
  );
});
