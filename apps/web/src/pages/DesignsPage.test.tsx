import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignSummary, Me } from "../api";
import { aDesign, noDiagram, received, running, signed } from "../test-utils/designs";
import { at, go, openApp, someone } from "../test-utils/open";
import { POLL_MS } from "../use-poll";

const TOM = someone("project_team");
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
    expect(intake).toHaveTextContent("Not reviewed yet");
    expect(intake).toHaveTextContent("Stuck 3 days");
    const [toSign, live, stuck] = (await column("Architecture 3")).getAllByRole("link");
    expect(toSign).toHaveTextContent("Sign2 open findings");
    expect(toSign).toHaveTextContent("Today");
    expect(live).toHaveTextContent("Live");
    expect(live).toHaveTextContent("SASE1 day here");
    expect(stuck).toHaveTextContent("Stopped");
    expect(stuck).toHaveTextContent("Stuck today");
    expect((await column("Testing 0")).getByText("Nothing here now.")).toBeVisible();
    expect((await column("Signed 1")).getByRole("link")).toHaveTextContent("Signed 20 Dec 2026");
    expect(screen.queryByRole("button", { name: "Add a design" })).toBeNull();
  });

  it("shows the same designs as a list", async () => {
    const { user } = open(TOM, [
      aDesign(),
      running,
      signed,
      stopped,
      aDesign({ id: "D-6", name: "In line", review: { id: "R-6", status: "queued" } }),
      aDesign({ id: "D-7", name: "Back", review: { id: "R-7", status: "sent-back" } }),
      aDesign({ id: "D-8", name: "No rules", review: null, aiSystem: false }),
    ]);
    await user.click(await screen.findByRole("tab", { name: "List" }));
    const rows = within(screen.getByRole("list", { name: "Designs" })).getAllByRole("link");
    expect(rows).toHaveLength(7);
    [
      "Waiting to be signed",
      "The architects are on it now",
      "The design is signed",
      "The review stopped",
      "Next in line for the architects",
      "Sent back for a new version",
      "Waiting for rules to be published",
    ].forEach((says, index) => {
      expect(rows[index]).toHaveTextContent(says);
    });
    expect(rows[0]).toHaveTextContent("AI system: design and go-live, Claims");
  });

  it("looks again while agents are at work, and stops when they're done", async () => {
    vi.useFakeTimers();
    const { list } = open(ALEX, [running]);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(list).toHaveBeenCalledTimes(1);
    list.mockResolvedValue([aDesign({ id: "D-0002" })]);
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Waiting for a named architect.")).toBeVisible();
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
    expect(screen.queryByRole("button", { name: "Add a design" })).toBeNull();
  });

  it("says when it can't load", async () => {
    at("designs");
    openApp(ALEX, { designs: { list: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });

  it("adds a design, and its card shows behind the answer", async () => {
    const submit = vi.fn(() => Promise.resolve(received()));
    const { user, list } = open(TOM, [], { submit });
    await user.click(await screen.findByRole("button", { name: "Add a design" }));
    list.mockResolvedValue([aDesign({ id: "D-0009", name: "New one" })]);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "New one");
    await user.upload(screen.getByLabelText("Files"), new File(["#"], "a.md"));
    await user.click(screen.getByRole("button", { name: "Send it in" }));
    await user.click(await screen.findByRole("link", { name: "See the board" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect((await column("Architecture 1")).getByText("New one")).toBeVisible();
  });
});

it("opens one design at its own address", () => {
  open(ALEX, []);
  go("designs/D-0001");
  expect(screen.getByRole("heading", { level: 1, name: "D-0001" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Back to designs" })).toHaveAttribute(
    "href",
    "#/designs",
  );
});
