import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Home, type Me } from "../api";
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

  it("asks the desk what's typed in the box", async () => {
    const { user } = open(TOM, { projectTeam: { waiting: [], designs: [] } });
    await user.type(screen.getByRole("textbox"), "Which pattern?{Enter}");
    expect(await screen.findByRole("complementary", { name: "Ask the desk" })).toBeVisible();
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
    speed: {
      needs: 3,
      days: 90,
      signed: { count: 5, averageHours: 96 },
      drafts: { count: 9, averageMinutes: 12.4, inTime: 8, target: 30 },
    },
    accuracy: { above: 5, scored: 5, agents: 5 },
    uptime: { percent: 99.9, since: daysAgo(30), days: 30 },
    alerts: [],
    engine: { running: true, hasModel: true, uptime: { percent: 99.5, since: daysAgo(30) } },
    model: { names: ["Haiku"], tested: true, untested: [] },
    rules: { repo: "acme/rules", branch: "main", lastSyncedAt: daysAgo(1) },
    inUse: { number: 2, publishedAt: daysAgo(1) },
    signIn: { failedToday: 0 },
    backups: { checkedAt: daysAgo(1), late: false },
    changes: [
      { id: 2, at: daysAgo(1), by: "Mei Tanaka", what: "Published version 2" },
      { id: 1, at: daysAgo(1), by: null, what: "Started" },
    ],
  };
  const figures = async () =>
    [...(await screen.findByRole("navigation", { name: "How arch-desk is running" })).children].map(
      (each) => each.textContent,
    );
  const health = () =>
    within(screen.getByRole("list", { name: "Health" }))
      .getAllByRole("listitem")
      .map((each) => each.textContent);

  it("shows speed, accuracy, uptime, health checks and the latest changes, and no designs", async () => {
    open(JORDAN, { administrator: well });
    expect(await figures()).toEqual([
      "4 days from submitted to signed, on average",
      "5 of 5 agents above their accuracy target",
      "99.9% up in the last 30 days",
      "7 people with access",
    ]);
    expect(screen.getByText("Nothing needs a look.")).toBeVisible();
    expect(health()).toEqual([
      "Review engineRunning, with a model. Up 99.5%Working",
      "DraftsReady in 12 minutes on average. 8 of 9 within 30On time",
      "AI modelHaikuAccuracy tested",
      expect.stringMatching(/^Rules connectionLast synced .+\. Version 2 in useConnected$/),
      "Sign-inNone failed in the last dayWorking",
      expect.stringMatching(/^BackupsLast one restored cleanly .+Working$/),
    ]);
    expect(screen.getByText("Published version 2")).toBeVisible();
    expect(screen.getByText(/^arch-desk, /)).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("says what it's waiting for on a new install, and what stops reviews", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        people: 1,
        speed: {
          ...well.speed,
          signed: { count: 1, averageHours: null },
          drafts: { count: 0, averageMinutes: null, inTime: 0, target: 30 },
        },
        accuracy: { above: 0, scored: 0, agents: 5 },
        uptime: { percent: null, since: null, days: 30 },
        engine: { running: false, hasModel: false, uptime: { percent: null, since: null } },
        model: { names: ["Haiku"], tested: false, untested: ["Haiku", "Sonnet"] },
        rules: null,
        inUse: null,
        backups: { checkedAt: null, late: true },
        changes: [],
      },
    });
    expect(await figures()).toEqual([
      "Not yet from submitted to signed. It needs 3 signed in 90 days, and has 1",
      "Not yet agents above their accuracy target. None is scored on this model",
      "Not yet time up. It needs a day of running to measure",
      "1 person with access",
    ]);
    const look = await rows("Needs a look");
    expect(look.map((each) => each.to)).toEqual([
      "#/settings/rules",
      "#/settings/model",
      "#/settings/model",
    ]);
    expect(look[1]?.says).toContain("isn't running");
    expect(look[2]?.says).toContain("2 models aren't tested yet");
    expect(health()).toEqual([
      "Review engineIt hasn't checked inNot running",
      "DraftsNot enough yet: 0 drafts, and it needs 3Not yet",
      "AI modelHaikuNot tested",
      "Rules connectionNo repo yetNot connected",
      "Sign-inNone failed in the last dayWorking",
      "BackupsNo daily backup has been tested yetNone yet",
    ]);
    expect(screen.getByText("No changes yet.")).toBeVisible();
  });

  it("asks for the model key, for rules to be published and for a model to be tested", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        speed: {
          ...well.speed,
          signed: { count: 3, averageHours: 0.4 },
          drafts: { count: 4, averageMinutes: 41, inTime: 1, target: 30 },
        },
        accuracy: { above: 4, scored: 5, agents: 5 },
        uptime: { percent: 100, since: daysAgo(3), days: 30 },
        engine: { ...well.engine, hasModel: false },
        model: { ...well.model, untested: ["Sonnet"] },
        rules: { repo: "acme/rules", branch: "main", lastSyncedAt: null },
        inUse: null,
      },
    });
    const [speed, accuracy, up] = await figures();
    expect(speed).toContain("Under an hour");
    expect(accuracy).toContain("4 of 5");
    expect(up).toMatch(/^100% up since \d/);
    expect(screen.getByRole("link", { name: /4 of 5/ })).toHaveClass("hot");
    const look = await rows("Needs a look");
    expect(look[0]?.says).toContain("No rules are published yet");
    expect(look[1]?.says).toContain("has no model key");
    expect(look[2]?.says).toContain("One model isn't tested yet");
    expect(screen.getByText("Not synced yet. None published")).toBeVisible();
    expect(screen.getByText("No key")).toBeVisible();
    expect(screen.getByText("Slow")).toBeVisible();
  });

  describe("with alerts", () => {
    const failed = {
      id: "a-1",
      kind: "review" as const,
      title: "The review of D-0005 failed",
      detail: "Version 1 has no draft to sign.",
      todo: "Ask an architect to read why, then carry on",
      openedAt: daysAgo(0.1),
      trace: "abc123",
    };
    const signIns = {
      ...failed,
      id: "a-2",
      kind: "sign-ins" as const,
      title: "Failed sign-ins have jumped",
      trace: null,
    };
    const withAlerts = (handled: (id: string) => Promise<void>) => {
      at("home");
      const get = vi.fn(() =>
        Promise.resolve(
          aHome({
            administrator: { ...well, alerts: [failed, signIns], signIn: { failedToday: 12 } },
          }),
        ),
      );
      openApp(JORDAN, { home: { get, handled } });
      return { get, user: userEvent.setup() };
    };

    it("opens one, says what to do, and takes it off once it's handled", async () => {
      const handled = vi.fn(() => Promise.resolve());
      const { user, get } = withAlerts(handled);
      await user.click(await screen.findByRole("button", { name: /D-0005 failed/ }));
      const dialog = within(screen.getByRole("dialog", { name: failed.title }));
      expect(dialog.getByText("Ask an architect to read why, then carry on.")).toBeVisible();
      expect(dialog.getByText("abc123")).toBeVisible();
      // An administrator can't open a design, so there's no link to one.
      expect(dialog.queryByRole("link")).toBeNull();
      get.mockResolvedValue(aHome({ administrator: well }));
      await user.click(dialog.getByRole("button", { name: "Mark as handled" }));
      expect(handled).toHaveBeenCalledWith("a-1");
      expect(await screen.findByText("Nothing needs a look.")).toBeVisible();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("leads to where to look, and says why it couldn't be handled", async () => {
      const { user } = withAlerts(() => Promise.reject(new ApiError(404, "It has closed.")));
      expect(await screen.findByText("12 failed in the last day")).toBeVisible();
      await user.click(screen.getByRole("button", { name: /sign-ins have jumped/ }));
      expect(screen.getByRole("link", { name: "Open the audit log" })).toHaveAttribute(
        "href",
        "#/settings/audit",
      );
      await user.click(screen.getByRole("button", { name: "Mark as handled" }));
      expect(await screen.findByText("It has closed.")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
