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
  stuck: { kind: "stopped", reason: "Solution reviewer timed out after two attempts" },
});

function open(me: Me, designs: DesignSummary[], over = {}) {
  at("designs");
  const list = vi.fn(() => Promise.resolve(designs));
  openApp(me, { designs: { list, ...over } });
  return { list, user: userEvent.setup() };
}
const links = async () =>
  within(await screen.findByRole("table", { name: "Reviews" })).getAllByRole("link");
const order = async () => (await links()).map((row) => row.getAttribute("href")?.slice(-6));
const rowOf = (name: RegExp) => screen.getByRole("row", { name });

afterEach(() => {
  vi.useRealTimers();
});

describe("the reviews", () => {
  it("lists every design, the ones that need this person first", async () => {
    open(ALEX, [signed, running, noDiagram, aDesign(), stopped]);
    expect(await order()).toEqual(["D-0001", "D-0005", "D-0002", "D-0003", "D-0004"]);
    expect(screen.getAllByRole("columnheader").map((each) => each.textContent)).toEqual([
      ...["Risk", "Design", "Findings", "Assigned to", "Due"],
    ]);
    const mine = rowOf(/Claim photo reader/);
    expect(mine).toHaveTextContent("2 findings · Medium severityAwaiting your decision");
    expect(mine).toHaveTextContent("D-0001 · Claims · Version 1 · Sam Rivera");
    expect(mine).toHaveTextContent("29 Dec 20264 working days left");
    expect(rowOf(/Hospital cover/)).toHaveTextContent("AI review in progress");
    expect(rowOf(/Member website/)).toHaveTextContent("Information needed");
    expect(rowOf(/Policy wording/)).toHaveTextContent("No open findingsApproved");
    expect(rowOf(/Policy wording/)).toHaveTextContent("Decided 20 Dec 2026");
  });

  it("keeps an interrupted review apart from risk, and can retry it", async () => {
    const carryOn = vi.fn(() => Promise.resolve());
    at("designs");
    const list = vi.fn(() => Promise.resolve([stopped]));
    openApp(ALEX, { designs: { list }, review: { carryOn } });
    const user = userEvent.setup();
    await links();
    const row = rowOf(/Branch visit/);
    expect(row).toHaveTextContent("Not assessed");
    expect(row).toHaveTextContent("Solution reviewer timed out after two attempts");
    await user.click(
      screen.getByRole("button", { name: "Retry the review of Branch visit notes" }),
    );
    expect(carryOn).toHaveBeenCalledWith("D-0005");
    expect(await screen.findByText(/has started again/)).toBeVisible();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("offers no retry to someone who can't carry a review on", async () => {
    open({ ...ALEX, can: ALEX.can.filter((each) => each !== "reviews.carry-on") }, [stopped]);
    await links();
    expect(screen.queryByRole("button", { name: /Retry/ })).toBeNull();
  });

  it("opens one state at a time, and only shows a rare one while there is one", async () => {
    const { user } = open(ALEX, [aDesign(), running, noDiagram, signed]);
    for (const [name, to] of [
      ["Awaiting your decision1", "D-0001"],
      ["AI review in progress1", "D-0002"],
      ["Information needed1", "D-0003"],
      ["Approved1", "D-0004"],
    ] as const) {
      await user.click(await screen.findByRole("button", { name }));
      expect(await order()).toEqual([to]);
    }
    expect(screen.getByRole("button", { name: "Changes requested0" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Review interrupted/ })).toBeNull();
  });

  it("filters by business domain, AI reviewer and architect, and the counts follow", async () => {
    const theirs = aDesign({
      id: "D-0009",
      team: { id: "cards", name: "Cards", architect: "Priya Natarajan" },
      reviewers: ["domain-architect"],
    });
    const more = ["D-0010", "D-0011"].map((id) => aDesign({ id }));
    const { user } = open(ALEX, [aDesign(), theirs, ...more]);
    await links();
    const pick = (label: string, option: string) =>
      user.selectOptions(screen.getByRole("combobox", { name: label }), option);
    await pick("Business domain", "Cards");
    expect(await order()).toEqual(["D-0009"]);
    expect(screen.getByRole("button", { name: "All1" })).toBeVisible();
    await pick("Assigned reviewer", "Priya Natarajan");
    await pick("AI reviewer", "security-architect");
    expect(screen.getByText("No designs match.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear the filters" }));
    expect(await links()).toHaveLength(4);
  });

  it("has nothing to filter or sort when they can all be seen at once", async () => {
    open(ALEX, [aDesign()]);
    await links();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("puts late ones first, then the most serious, and sorts other ways", async () => {
    const { user } = open(ALEX, [
      aDesign({
        ...{ id: "D-0001", serious: { high: 0, medium: 0 }, openFindings: 0 },
        ...{ dueOn: "2026-12-23", submittedAt: "2026-12-22T01:00:00.000Z" },
      }),
      aDesign({
        ...{ id: "D-0002", serious: { high: 1, medium: 0 } },
        ...{ dueOn: null, answerIn: null, updatedAt: "2026-12-22T01:00:00.000Z" },
      }),
      aDesign({ id: "D-0003", answerIn: -1, dueOn: "2026-12-22" }),
      { ...signed, id: "D-0004" },
    ]);
    expect(await order()).toEqual(["D-0003", "D-0002", "D-0001", "D-0004"]);
    expect(screen.getByText("1 working day overdue")).toBeVisible();
    for (const [by, first] of [
      ["Risk", "D-0002"],
      ["Deadline", "D-0003"],
      ["Submission date", "D-0001"],
      ["Last activity", "D-0002"],
    ] as const) {
      await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), by);
      expect((await order())[0]).toBe(first);
    }
  });

  it("brings in a review made in a coding agent", async () => {
    const { user } = open(ALEX, [aDesign()]);
    await user.click(await screen.findByRole("button", { name: "Import a completed review" }));
    expect(await screen.findByRole("dialog", { name: "Import a completed review" })).toBeVisible();
  });

  it("looks again while agents are at work, and stops when they're done", async () => {
    vi.useFakeTimers();
    const { list } = open(ALEX, [running]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(list).toHaveBeenCalledTimes(1);
    list.mockResolvedValue([aDesign({ id: "D-0002" })]);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(list).toHaveBeenCalledTimes(2);
    expect(rowOf(/Awaiting your decision/)).toBeVisible();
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
