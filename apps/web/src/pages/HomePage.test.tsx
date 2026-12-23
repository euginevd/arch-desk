import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Home, Me } from "../api";
import { aDesign, aHome, noDiagram, received, signed } from "../test-utils/designs";
import { at, openApp, someone } from "../test-utils/open";

function open(me: Me, home: Partial<Home>, designs = {}) {
  at("home");
  const get = vi.fn(() => Promise.resolve(aHome(home)));
  openApp(me, { home: { get }, designs });
  return { get, user: userEvent.setup() };
}
const rows = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("link")
    .map((row) => ({ to: row.getAttribute("href"), says: row.textContent }));

const TOM = someone("project_team");
const ALEX = someone("named_architect");
const JORDAN = someone("administrator");
const NONE = { underWay: 0, stuck: 0, exceptionsEnding: 0, signedThisMonth: 0 };
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe("a project team's Home", () => {
  const task = {
    design: { id: "D-0003", name: "Member website move" },
    since: daysAgo(3),
    detail: "The review can't start without it.",
  };

  it("lists what waits on the team, its own designs and what the agents finished", async () => {
    open(TOM, {
      projectTeam: {
        waiting: [
          { ...task, kind: "add-parts", title: "Add a diagram", from: "Intake check", days: 3 },
          { ...task, kind: "fix-asked", title: "Fix a finding", from: "Alex Reid", days: 0 },
        ],
        designs: [aDesign(), noDiagram],
      },
      justFinished: [
        {
          agent: "intake",
          label: "Intake check",
          says: "sent Member website move back",
          design: task.design,
          version: 1,
          at: new Date().toISOString(),
        },
      ],
    });
    const waiting = await rows("Waiting on you");
    expect(waiting).toHaveLength(2);
    expect(waiting[0]?.to).toBe("#/designs/D-0003");
    expect(waiting[0]?.says).toContain("Intake check, 3 days ago");
    expect(waiting[0]?.says).toContain("Stuck 3 days");
    expect(waiting[1]?.says).toContain("Alex Reid, today");
    const own = await rows("Your designs");
    expect(own[0]?.says).toContain("Waiting to be signed");
    expect(own[1]?.says).toContain("Missing a diagram and what data it handles");
    expect((await rows("Just finished"))[0]).toEqual({
      to: "#/designs/D-0003",
      says: expect.stringContaining("Intake check sent Member website move back") as string,
    });
    expect(
      screen.getByRole("button", { name: "What is missing from Member website move?" }),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "At a glance" })).toBeNull();
  });

  it("sends a design in from an empty Home, then shows it", async () => {
    const submit = vi.fn(() => Promise.resolve(received()));
    const empty = { projectTeam: { waiting: [], designs: [] } };
    const { user, get } = open(TOM, empty, { submit });
    expect(await screen.findByText("Nothing is waiting on you.")).toBeVisible();
    expect(screen.getByText(/haven't finished anything/)).toBeVisible();
    get.mockResolvedValue(
      aHome({ projectTeam: { waiting: [], designs: [aDesign({ id: "D-0009" })] } }),
    );
    await user.click(screen.getByRole("button", { name: "Send in a design" }));
    const file = new File(["# Reader"], "design.md");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Claim photo reader");
    await user.upload(screen.getByLabelText("Files"), file);
    await user.click(screen.getByRole("button", { name: "Send it in" }));
    expect(await screen.findByRole("dialog", { name: "Your design is in" })).toBeVisible();
    expect(submit).toHaveBeenCalledWith(
      { name: "Claim photo reader", team: "claims", aiSystem: false },
      { files: [file] },
    );
    expect((await rows("Your designs"))[0]?.to).toBe("#/designs/D-0009");
  });

  it("starts from a file or a repo in the ask box", async () => {
    const { user } = open(TOM, { projectTeam: { waiting: [], designs: [] } });
    await user.click(screen.getByRole("button", { name: "Link a repo" }));
    expect(screen.getByRole("textbox", { name: "Repo" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Link a repo" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Add a file" }));
    expect(screen.getByLabelText("Files")).toBeVisible();
  });

  it("says a question went nowhere while there's no assistant", async () => {
    const { user } = open(TOM, { projectTeam: { waiting: [], designs: [] } });
    await user.type(screen.getByRole("textbox"), "Which pattern?{Enter}");
    expect(screen.getByText(/The assistant isn't here yet/)).toBeVisible();
  });

  it("shows the server's reason when it can't load", async () => {
    at("home");
    openApp(TOM, { home: { get: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });
});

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

  it("lists decisions to sign, then exceptions about to end, with four figures", async () => {
    open(ALEX, {
      namedArchitect: {
        toSign: [aDesign()],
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
    expect(waiting[1]?.to).toBe("#/decisions");
    expect(waiting[1]?.says).toContain("Allowed until 4 Jan 202712 days");
    expect(waiting[2]?.says).toContain("Ends today");
    expect(waiting[3]?.says).toContain("Priya Natarajan asked for the fix");
    expect(waiting[3]?.says).toContain("An exception has ended");
    const figures = within(screen.getByRole("navigation", { name: "At a glance" }));
    expect(figures.getAllByRole("link").map((each) => each.textContent)).toEqual([
      "1 review under way",
      "1 review stuck",
      "1 exception ending within a month",
      "1 decision signed this month",
    ]);
  });

  it("can't send a design in, and says so when nothing waits", async () => {
    open(ALEX, { namedArchitect: { toSign: [], exceptions: [], figures: NONE } });
    expect(await screen.findByText("Nothing is waiting on you.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add a file" })).toBeNull();
    expect(screen.getByRole("link", { name: "0 reviews stuck" })).not.toHaveClass("hot");
  });
});

describe("a rules owner's Home", () => {
  const version = {
    number: 3,
    repo: "acme/rules",
    status: "ready",
    ruleCount: 12,
    problems: [],
    loadedBy: "Jordan Lee",
    loadedAt: daysAgo(0.1),
  };
  it("lists versions to check, with no ask box", async () => {
    open(someone("rules_owner"), {
      rulesOwner: {
        waiting: [version, { ...version, number: 4, status: "broken", problems: ["No id"] }],
      },
    });
    const waiting = await rows("Waiting on you");
    expect(waiting[0]?.to).toBe("#/standards");
    expect(waiting[0]?.says).toContain("12 rules from acme/rules");
    expect(waiting[0]?.says).toContain("Loaded by Jordan Lee, 2 hours ago");
    expect(waiting[1]?.says).toContain("1 problem");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("Just finished")).toBeNull();
  });
  it("points to the rules in use when there are none to check", async () => {
    open(someone("rules_owner"), { rulesOwner: { waiting: [] } });
    expect(await screen.findByRole("link", { name: "See the rules in use" })).toHaveAttribute(
      "href",
      "#/standards",
    );
  });
});

describe("risk and audit's Home", () => {
  it("lists the newest signed decisions", async () => {
    open(someone("risk_audit"), {
      riskAudit: {
        newlySigned: [
          {
            id: "DR-0004",
            design: { id: signed.id, name: signed.name },
            result: "approve-with-conditions",
            signedBy: "Alex Reid",
            signedAt: "2026-12-20T01:00:00.000Z",
            projectTeam: "Claims",
          },
        ],
      },
    });
    const [first] = await rows("Newly signed");
    expect(first?.to).toBe("#/decisions/DR-0004");
    expect(first?.says).toContain("Signed by Alex Reid");
    expect(first?.says).toContain("Conditions");
  });
  it("says when none are signed", async () => {
    open(someone("risk_audit"), { riskAudit: { newlySigned: [] } });
    expect(await screen.findByText("No decision has been signed yet.")).toBeVisible();
  });
});

describe("an administrator's Home", () => {
  const well: NonNullable<Home["administrator"]> = {
    people: 7,
    engine: { running: true, hasModel: true },
    rules: { repo: "acme/rules", branch: "main", lastSyncedAt: daysAgo(1) },
    inUse: { number: 2, publishedAt: daysAgo(1) },
    budget: null,
    changes: [
      { id: 2, at: daysAgo(1), by: "Mei Tanaka", what: "Published version 2" },
      { id: 1, at: daysAgo(1), by: null, what: "Started" },
    ],
  };
  it("says all is well, with only what the server knows", async () => {
    open(JORDAN, { administrator: well });
    expect(await screen.findByText("Nothing needs a look.")).toBeVisible();
    for (const says of ["Working", "Connected", "Version 2", "7", "Published version 2"]) {
      expect(screen.getByText(says)).toBeVisible();
    }
    expect(screen.getByText(/^arch-desk, /)).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
  it("lists what stops reviews on a new install", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        engine: { running: false, hasModel: false },
        rules: null,
        inUse: null,
        budget: "80% of the month's budget is spent.",
        changes: [],
      },
    });
    const look = await rows("Needs a look");
    expect(look.map((each) => each.to)).toEqual([
      "#/settings/rules",
      "#/settings/model",
      "#/settings/model",
    ]);
    expect(look[1]?.says).toContain("isn't running");
    for (const says of ["Not running", "Not connected", "None", "No changes yet."]) {
      expect(screen.getByText(says)).toBeVisible();
    }
  });
  it("asks for the model key, and for rules to be published", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        engine: { running: true, hasModel: false },
        rules: { repo: "acme/rules", branch: "main", lastSyncedAt: null },
        inUse: null,
      },
    });
    const look = await rows("Needs a look");
    expect(look[0]?.says).toContain("No rules are published yet");
    expect(look[1]?.says).toContain("has no model key");
    expect(screen.getByText("acme/rules, not synced yet")).toBeVisible();
    await waitFor(() => {
      expect(screen.getByText("No key")).toBeVisible();
    });
  });
});
