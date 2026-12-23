import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Home, type Me } from "../api";
import { theTeams } from "../test-utils/agents";
import { aHome } from "../test-utils/designs";
import { at, openApp, someone } from "../test-utils/open";

const JORDAN = someone("administrator");
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

function open(me: Me, home: Partial<Home>) {
  at("overview");
  const get = vi.fn(() => Promise.resolve(aHome(home)));
  openApp(me, { home: { get } });
  return { get, user: userEvent.setup() };
}
const rows = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("link")
    .map((row) => ({ to: row.getAttribute("href"), says: row.textContent }));

describe("Overview", () => {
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
    model: { practice: false, writingHelp: null, names: ["Haiku"], tested: true, untested: [] },
    rules: { repo: "acme/rules", branch: "main", lastSyncedAt: daysAgo(1) },
    inUse: { number: 2, publishedAt: daysAgo(1) },
    signIn: { failedToday: 0 },
    backups: { checkedAt: daysAgo(1), late: false },
    week: { days: 7, sentIn: 6, signed: 2, spentUsd: 1.5 },
    queue: { waiting: 1, running: 0 },
    working: ["chief-architect"],
    activity: [
      {
        ...{ agent: "chief-architect", label: "Chief reviewer", says: "Drafting D-0006" },
        ...{ version: 1, at: daysAgo(0), working: true },
      },
    ],
    budget: { spentUsd: 4, monthlyUsd: 50, state: "ok" },
    changes: [
      { id: 2, at: daysAgo(1), by: "Mei Tanaka", what: "Published version 2" },
      { id: 1, at: daysAgo(1), by: null, what: "Started" },
    ],
  };
  const figures = async () =>
    [...(await screen.findByRole("list", { name: "How arch-desk is running" })).children].map(
      (each) => each.textContent,
    );
  const health = () =>
    within(screen.getByRole("list", { name: "Health" }))
      .getAllByRole("listitem")
      .map((each) => each.textContent);

  const stands = () => screen.getByRole("region", { name: "How things stand" });
  const more = (says: string) => userEvent.click(screen.getByText(says));

  it("shows speed, accuracy, uptime, health checks and the latest changes, and no designs", async () => {
    open(JORDAN, { administrator: well });
    expect(await figures()).toEqual([
      "Submitted to signed4 dayson average, 90 days",
      "In the queue1nothing running",
      "Spend this monthUS$4.00of US$50.00",
      "Failed sign-ins0in the last day",
      "Time up99.9%in the last 30 days",
      "People7with access",
    ]);
    expect(stands()).toHaveTextContent(
      "Everything is running.Every AI reviewer meets its quality threshold. Reviews use rules version 2.",
    );
    expect(within(stands()).queryByRole("link")).toBeNull();
    expect(screen.getByRole("region", { name: "Last 7 days" })).toHaveTextContent(
      "Designs sent in6Signed2SpentUS$1.50",
    );
    expect(health()).toEqual([
      "Review engineRunning, with a model. Up 99.5%Working",
      "DraftsReady in 12 minutes on average. 8 of 9 within 30On time",
      "AI modelHaikuAccuracy checked",
      expect.stringMatching(/^Rules connectionLast synced .+\. Version 2 in useConnected$/),
      "Sign-inNone failed in the last dayWorking",
      expect.stringMatching(/^BackupsLast one restored cleanly .+Working$/),
    ]);
    expect(screen.getByRole("link", { name: "Audit log" })).toHaveAttribute("href", "#/audit");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("shows each built agent, and says which one is working", async () => {
    at("overview");
    openApp(JORDAN, {
      home: { get: () => Promise.resolve(aHome({ administrator: well })) },
      agents: { teams: () => Promise.resolve(theTeams()) },
    });
    const team = await screen.findByRole("list", { name: "The agent team" });
    const chief = within(team).getByRole("link", { name: /Chief reviewer/ });
    expect(chief).toHaveAttribute("href", "#/agents/chief-architect");
    expect(chief).toHaveTextContent("Working");
    const security = within(team).getByRole("link", { name: /Security reviewer/ });
    expect(security).toHaveTextContent("Idle");
    expect(security).toHaveTextContent("Not scored");
    expect(within(team).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("list", { name: "Happening now" })).toHaveTextContent(
      "Drafting D-0006",
    );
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
        model: {
          practice: false,
          writingHelp: null,
          names: ["Haiku"],
          tested: false,
          untested: ["Haiku", "Sonnet"],
        },
        rules: null,
        inUse: null,
        backups: { checkedAt: null, late: true },
        changes: [],
      },
    });
    expect(await figures()).toEqual([
      "Submitted to signedNot yet1 of the 3 it needs",
      "In the queue1nothing running",
      "Spend this monthUS$4.00of US$50.00",
      "Failed sign-ins0in the last day",
      "Time upNot yetneeds a day of running",
      "People1with access",
    ]);
    expect(within(stands()).getByRole("link", { name: "Open Connections" })).toHaveAttribute(
      "href",
      "#/connections",
    );
    await more("2 more things to look at");
    const look = await rows("Needs a look");
    expect(look.map((each) => each.to)).toEqual(["#/settings/model", "#/settings/model"]);
    expect(look[0]?.says).toContain("isn't running");
    expect(look[1]?.says).toContain("2 models aren't checked yet");
    expect(health()).toEqual([
      "Review engineIt hasn't checked inNot running",
      "DraftsNot enough yet: 0 drafts, and it needs 3Not yet",
      "AI modelHaikuNot checked",
      "Rules connectionNo repo yetNot connected",
      "Sign-inNone failed in the last dayWorking",
      "BackupsNo daily backup has been checked yetNone yet",
    ]);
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
    const [speed, , , , up] = await figures();
    expect(speed).toContain("Under an hour");
    expect(up).toMatch(/^Time up100%since \d/);
    expect(stands()).toHaveTextContent("No rules are published yet");
    await more("2 more things to look at");
    const look = await rows("Needs a look");
    expect(look[0]?.says).toContain("has no model key");
    expect(look[1]?.says).toContain("One model isn't checked yet");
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
      at("overview");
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
      await user.click(await screen.findByRole("button", { name: "Take a look" }));
      const dialog = within(screen.getByRole("dialog", { name: failed.title }));
      expect(dialog.getByText("Ask an architect to read why, then carry on.")).toBeVisible();
      expect(dialog.getByText("abc123")).toBeVisible();
      // An administrator can't open a design, so there's no link to one.
      expect(dialog.queryByRole("link")).toBeNull();
      get.mockResolvedValue(aHome({ administrator: well }));
      await user.click(dialog.getByRole("button", { name: "Mark as handled" }));
      expect(handled).toHaveBeenCalledWith("a-1");
      expect(await screen.findByText("Everything is running.")).toBeVisible();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("leads to where to look, and says why it couldn't be handled", async () => {
      const { user } = withAlerts(() => Promise.reject(new ApiError(404, "It has closed.")));
      expect(await screen.findByText("12 failed in the last day")).toBeVisible();
      await more("1 more thing to look at");
      await user.click(screen.getByRole("button", { name: /sign-ins have jumped/ }));
      expect(screen.getByRole("link", { name: "Open the audit log" })).toHaveAttribute(
        "href",
        "#/audit",
      );
      await user.click(screen.getByRole("button", { name: "Mark as handled" }));
      expect(await screen.findByText("It has closed.")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
