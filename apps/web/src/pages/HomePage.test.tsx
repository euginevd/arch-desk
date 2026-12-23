import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Home, Me } from "../api";
import { aDesign, aHome } from "../test-utils/designs";
import { aRow, aStage } from "../test-utils/go-live";
import { at, openApp, someone } from "../test-utils/open";

function open(me: Me, home: Partial<Home>) {
  at("home");
  const get = vi.fn(() => Promise.resolve(aHome(home)));
  openApp(me, { home: { get } });
  return { get, user: userEvent.setup() };
}
const rows = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("link")
    .map((row) => ({ to: row.getAttribute("href"), says: row.textContent }));

const ALEX = someone("named_architect");
const NONE = { underWay: 0, stuck: 0, exceptionsEnding: 0, signedThisMonth: 0 };

describe("a named architect's Home", () => {
  const exception = {
    id: "E-0001",
    designId: "D-0004",
    designName: "Policy wording search",
    title: "One login is shared",
    rule: "STD-901",
    endsOn: "2027-01-04",
    state: "ending" as const,
    daysLeft: 12,
    fixAsked: null,
  };

  it("lists decisions to sign, then exceptions about to end, with three figures", async () => {
    open(ALEX, {
      namedArchitect: {
        toSign: [aDesign()],
        messages: [],
        goLive: [],
        exceptions: [
          exception,
          { ...exception, id: "E-0002", daysLeft: 0 },
          {
            ...exception,
            id: "E-0003",
            state: "ended",
            daysLeft: -2,
            fixAsked: { by: "Priya Natarajan" },
          },
        ],
        figures: { underWay: 1, stuck: 1, exceptionsEnding: 1, signedThisMonth: 1 },
      },
    });
    const waiting = await rows("Waiting on you");
    expect(waiting[0]).toEqual({
      to: "#/designs/D-0001",
      says: expect.stringContaining("Decision ready for you") as string,
    });
    expect(waiting[1]?.to).toBe("#/decisions/E-0001");
    expect(waiting[1]?.says).toContain("Allowed until 4 Jan 202712 days");
    expect(waiting[2]?.says).toContain("Ends today");
    expect(waiting[3]?.says).toContain("Priya Natarajan asked for the fix");
    expect(waiting[3]?.says).toContain("An exception has ended");
    const figures = within(screen.getByRole("navigation", { name: "At a glance" }));
    expect(figures.getAllByRole("link").map((each) => each.textContent)).toEqual([
      "1 review under way",
      "1 review stuck",
      "1 decision signed this month",
    ]);
  });

  it("shows a team that's waiting for an answer, and opens what it wrote", async () => {
    const words = `Is that enough for a condition? ${"We can change it. ".repeat(20)}`;
    const message = {
      ...{ id: "m-2", design: { id: "D-0006", name: "Claim photo reader" }, team: "Claims" },
      ...{ by: "Sam Rivera", words, finding: "F-01", comment: null, at: new Date().toISOString() },
    };
    open(ALEX, {
      namedArchitect: {
        toSign: [],
        messages: [message],
        goLive: [],
        exceptions: [],
        figures: NONE,
      },
    });
    const [row] = await rows("Waiting on you");
    expect(row?.to).toBe("#/designs/D-0006/messages/m-2");
    expect(row?.says).toMatch(/Sam Rivera wrote to you.*Claim photo reader, Claims.*About F-01/);
    expect(row?.says).toContain("Is that enough for a condition?");
    expect(row?.says.length).toBeLessThan(260);
    expect(screen.getByText(/One team is waiting for your answer/)).toBeVisible();
  });

  it("lists a go-live review that waits on them, and opens it", async () => {
    const goLive = [aRow("D-7", "Shop assistant", aStage("sign", "architect", "Sign it"))];
    open(ALEX, {
      namedArchitect: { toSign: [], messages: [], exceptions: [], goLive, figures: NONE },
    });
    const [row] = await rows("Waiting on you");
    expect(row?.to).toBe("#/go-live/D-7");
    expect(row?.says).toContain("Sign it");
  });

  it("says so when nothing waits, and opens what the agents finished", async () => {
    open(ALEX, {
      namedArchitect: { toSign: [], messages: [], exceptions: [], goLive: [], figures: NONE },
      justFinished: [
        {
          agent: "intake",
          label: "Intake check",
          says: "sent Member website move back",
          design: { id: "D-0003", name: "Member website move" },
          version: 1,
          at: new Date().toISOString(),
        },
      ],
    });
    expect(await screen.findByText("Nothing needs you right now.")).toBeVisible();
    expect(screen.queryByRole("link", { name: /Start with/ })).toBeNull();
    expect(screen.getByRole("link", { name: "0 reviews stuck" })).not.toHaveClass("hot");
    expect((await rows("Just finished"))[0]).toEqual({
      to: "#/designs/D-0003",
      says: expect.stringContaining("Intake check sent Member website move back") as string,
    });
  });

  it("folds what the agents finished when plenty waits, and starts with the first", async () => {
    const toSign = ["1", "2", "3", "4", "5"].map((n) => aDesign({ id: `D-000${n}` }));
    open(ALEX, {
      namedArchitect: { toSign, messages: [], exceptions: [], goLive: [], figures: NONE },
    });
    expect(await screen.findByText(/Five designs are ready for you to sign/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Start with D-0001" })).toHaveAttribute(
      "href",
      "#/designs/D-0001",
    );
    expect(screen.getByText("Just finished").closest("details")).not.toHaveAttribute("open");
  });

  it("shows the server's reason when it can't load", async () => {
    at("home");
    openApp(ALEX, { home: { get: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });
});
