import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type Portfolio, type PortfolioApi, type PortfolioPlan } from "../api";
import { at, openApp, someone } from "../test-utils/open";
import { plan, portfolio, running, signed, system } from "../test-utils/portfolio";
import { placed } from "./portfolio/words";
import { tidy } from "./portfolio/words";

const TEAMS = ["assurance-team", "portfolio-team"];
const alex = someone("named_architect", { features: TEAMS });

afterEach(() => {
  vi.useRealTimers();
});

/** Opens the page. `server` can be changed later, as a new answer would. */
async function open(
  first: { portfolio?: Portfolio; plan?: PortfolioPlan },
  fakes: Partial<PortfolioApi> = {},
  path = "portfolio",
) {
  const server = { portfolio: first.portfolio ?? portfolio(), plan: first.plan ?? plan() };
  const read = vi.fn(() => Promise.resolve(server.plan));
  at(path);
  openApp(alex, {
    portfolio: { get: () => Promise.resolve(server.portfolio), plan: read, ...fakes },
  });
  await screen.findByRole("complementary");
  return { server, read };
}
const aside = () => within(screen.getByRole("complementary"));
const tab = (name: RegExp) => {
  fireEvent.click(screen.getByRole("tab", { name }));
};
const reasons = (label: string, text: string) => {
  fireEvent.change(aside().getByLabelText(label), { target: { value: text } });
};

describe("who sees it", () => {
  it("is on the reviewer's menu when the team is on", async () => {
    await open({});
    expect(screen.getByRole("link", { name: "Portfolio" })).toBeVisible();
  });

  it("is gone when the team is off, by its address too", () => {
    at("portfolio");
    openApp(someone("named_architect", { features: ["assurance-team"] }));
    expect(screen.queryByRole("link", { name: "Portfolio" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Portfolio" })).toBeNull();
  });

  it("isn't there for a project", () => {
    at("requester");
    openApp(someone("project_team", { features: TEAMS }));
    expect(screen.queryByRole("link", { name: "Portfolio" })).toBeNull();
  });
});

describe("a plan to sign", () => {
  it("lists the gaps before the changes, and says what's not known", async () => {
    await open({});
    const [first, second] = screen.getAllByRole("heading", { level: 2 });
    expect(first).toHaveTextContent("Settle first");
    expect(second).toHaveTextContent("Then change, in this order");
    expect(screen.getByText("No owner", { selector: "dt" })).toBeVisible();
    expect(screen.getByText("$160,000, 1 not known")).toBeVisible();
    expect(
      aside().getByText("First, write your reasons. Signing locks it, with 1 gap still open."),
    ).toBeVisible();
  });

  it("writes a planner's dates and dollars as the page does", () => {
    expect(tidy("115444000 dollars a year, by 2027-09-22.")).toBe(
      "$115,444,000 a year, by 22 Sept 2027.",
    );
    expect(tidy("D-0001 has 22 systems.")).toBe("D-0001 has 22 systems.");
  });

  it("shows each change in order, with who owns it and what it waits for", async () => {
    await open({});
    const steps = within(screen.getByRole("list", { name: "The changes, in order" }));
    const [first, second] = steps.getAllByRole("listitem");
    expect(first).toHaveTextContent(/Replace.*Overdue since/);
    expect(second).toHaveTextContent(/After 1.*No owner/);

    fireEvent.click(steps.getByRole("button", { name: /Move the old work/ }));
    const panel = within(await screen.findByRole("dialog"));
    expect(panel.getByText("$80,000 a year")).toBeVisible();
    expect(panel.getByText("The CLM system")).toBeVisible();
    expect(panel.getByText("2. Send payments by queue")).toBeVisible();
    expect(panel.getByText("The old system has no support")).toBeVisible();
  });

  it("needs a reason, then signs it and says who did", async () => {
    const decide = vi.fn<PortfolioApi["decide"]>(() => Promise.resolve(signed()));
    const { server } = await open({}, { decide });
    const button = aside().getByRole("button", { name: "Sign as Alex" });
    expect(button).toBeDisabled();
    reasons("Your reasons", "  The old one can't wait.  ");
    server.plan = signed();
    fireEvent.click(button);
    await waitFor(() => {
      expect(decide).toHaveBeenCalledWith("PP-0002", {
        result: "sign",
        reasons: "The old one can't wait.",
      });
    });
    expect(await aside().findByText(/Signed by Alex/)).toBeVisible();
    expect(aside().getByRole("heading", { name: "This is the plan." })).toHaveFocus();
    expect(aside().queryByRole("radio")).toBeNull();
  });

  it("sends it back, and says why when the server won't", async () => {
    const decide = vi.fn<PortfolioApi["decide"]>(() =>
      Promise.reject(new ApiError(409, "This plan was decided a moment ago.")),
    );
    await open({}, { decide });
    fireEvent.click(aside().getByRole("radio", { name: "Send back" }));
    reasons("What has to change, and why", "Find an owner first.");
    fireEvent.click(aside().getByRole("button", { name: "Send back" }));
    expect(await aside().findByRole("alert")).toHaveTextContent("decided a moment ago");
    expect(decide.mock.calls[0]?.[1].result).toBe("send-back");
  });
});

describe("the systems", () => {
  it("show the owner, lifecycle, cost and what's flagged", async () => {
    await open({});
    tab(/^Systems 3/);
    const row = (name: RegExp) => within(screen.getByRole("row", { name }));
    expect(row(/CLM/).getByText("$80,000")).toBeVisible();
    expect(row(/CLM/).getByText("Head of claims")).toBeVisible();
    expect(row(/OLD/).getByText(/^Ended/)).toBeVisible();
    expect(row(/PAY/).getByText("No owner")).toBeVisible();
    expect(row(/PAY/).getByText("No cost")).toBeVisible();
    // A missing cost is never shown as nothing.
    expect(row(/PAY/).queryByText("$0")).toBeNull();
  });

  it("name a file that couldn't be read, and a signed design that isn't in the list", async () => {
    await open({
      portfolio: portfolio({
        plans: [],
        problems: ["systems/bad.md: The name is missing."],
        systems: [system("D-0004", { listed: false, design: "D-0004" })],
      }),
    });
    expect(screen.getByText("systems/bad.md: The name is missing.")).toBeVisible();
    expect(screen.getByText("Not in the list")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "The D-0004 system" }));
    const panel = within(await screen.findByRole("dialog"));
    expect(panel.getByRole("link", { name: "D-0004" })).toHaveAttribute("href", "#/designs/D-0004");
  });

  it("say what to do when there are none", async () => {
    await open({ portfolio: portfolio({ systems: [], plans: [], rules: null }) });
    expect(screen.getByText("There are no systems yet.")).toBeVisible();
    expect(aside().queryByRole("button")).toBeNull();
  });
});

describe("making a plan", () => {
  it("asks for one, and shows each planner at work until the draft is in", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const none = portfolio({ plans: [] });
    const server = { portfolio: none, plan: running() };
    const ask = vi.fn(() => {
      server.portfolio = portfolio();
      return Promise.resolve("PP-0002");
    });
    await open(
      { portfolio: none },
      {
        get: () => Promise.resolve(server.portfolio),
        plan: () => Promise.resolve(server.plan),
        ask,
      },
    );
    fireEvent.click(aside().getByRole("button", { name: "Make a plan" }));
    const work = within(await screen.findByRole("list", { name: "The planners' work" }));
    expect(work.getAllByText("Working")).toHaveLength(2);
    expect(aside().queryByRole("button")).toBeNull();
    server.plan = plan();
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByRole("list", { name: "The changes, in order" })).toBeVisible();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("says why it stopped, and carries on from there", async () => {
    const carryOn = vi.fn(() => Promise.resolve());
    await open(
      {
        plan: plan({
          status: "stopped",
          draft: null,
          gaps: ["The portfolio planner failed twice while checking the list."],
        }),
      },
      { carryOn },
    );
    expect(
      aside().getByText("The portfolio planner failed twice while checking the list."),
    ).toBeVisible();
    fireEvent.click(aside().getByRole("button", { name: "Carry on" }));
    await waitFor(() => {
      expect(carryOn).toHaveBeenCalledWith("PP-0002");
    });
  });

  it("says why there can't be one now", async () => {
    await open({ plan: signed(), portfolio: portfolio({ notNow: "No engine is connected." }) });
    expect(aside().getByText("No engine is connected.")).toBeVisible();
    expect(aside().queryByRole("button")).toBeNull();
  });
});

describe("an earlier plan", () => {
  it("is only for reading, with a way to the newest one", async () => {
    const plans = [
      ...portfolio().plans,
      {
        id: "PP-0001",
        status: "superseded" as const,
        askedAt: "2026-11-01T01:00:00.000Z",
        decidedBy: "Alex",
        decidedAt: "2026-11-02T01:00:00.000Z",
      },
    ];
    await open(
      {
        portfolio: portfolio({ plans }),
        plan: signed({ id: "PP-0001", status: "superseded", replacedBy: "PP-0002" }),
      },
      {},
      "portfolio/PP-0001",
    );
    expect(screen.getByRole("complementary")).toHaveTextContent("Now replaced by PP-0002");
    expect(aside().queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "See the newest plan" })).toHaveAttribute(
      "href",
      "#/portfolio",
    );
    tab(/Earlier plans/);
    expect(screen.getByRole("link", { name: "PP-0002" })).toBeVisible();
  });
});

describe("where each change goes on the roadmap", () => {
  it("is one column after the last thing it waits for", () => {
    const [step] = plan().draft?.roadmap ?? [];
    if (!step) throw new Error("There's no step");
    const steps = [
      { ...step, id: "R-01", waitsFor: [] },
      { ...step, id: "R-02", waitsFor: ["R-01"] },
      { ...step, id: "R-03", waitsFor: [] },
      { ...step, id: "R-04", waitsFor: ["R-02", "R-03"] },
      { ...step, id: "R-05", waitsFor: ["R-03"] },
    ];
    expect(placed(steps).map(({ column, row }) => [column, row])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [2, 0],
      [1, 1],
    ]);
  });
});
