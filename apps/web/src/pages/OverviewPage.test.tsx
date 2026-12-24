import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Home, type Me } from "../api";
import { theTeams } from "../test-utils/agents";
import { aHome } from "../test-utils/designs";
import { at, holding, openApp, someone } from "../test-utils/open";

/** An admin who holds the other two roles too, so every link is there. */
const JORDAN = holding("administrator", "chief_architect", "operator");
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
      days: 30,
      signed: { count: 5, averageHours: 96 },
      drafts: { count: 9, averageMinutes: 12.4, inTime: 8, target: 30 },
    },
    accuracy: { above: 5, scored: 5, agents: 5 },
    uptime: { percent: 99.9, since: daysAgo(30), days: 30 },
    alerts: [],
    engine: { running: true, hasModel: true, uptime: { percent: 99.5, since: daysAgo(30) } },
    model: {
      practice: false,
      names: ["Haiku"],
      tested: true,
      untested: [],
      writingHelp: null,
      ran: null,
    },
    rules: { repo: "acme/rules", branch: "main", lastSyncedAt: daysAgo(1), syncFailed: false },
    inUse: { number: 2, publishedAt: daysAgo(1) },
    signIn: { failedToday: 0 },
    backups: { checkedAt: daysAgo(1), late: false },
    week: { days: 7, sentIn: 6, signed: 2, spentUsd: 1.5 },
    queue: { waiting: 1, running: 0 },
    reviews: { waiting: 1, running: 0 },
    working: ["chief-architect"],
    activity: [
      {
        ...{ agent: "chief-architect", label: "Chief reviewer", says: "Drafting D-0006" },
        ...{ version: 1, at: daysAgo(0), working: true },
      },
    ],
    budget: { spentUsd: 4, monthlyUsd: 50, state: "ok" },
    away: { count: 0, days: 90 },
    platform: [{ id: 3, at: daysAgo(1), by: "Mei Tanaka", what: "Added Tom Baker" }],
    changes: [
      { id: 2, at: daysAgo(1), by: "Mei Tanaka", what: "Published version 2" },
      { id: 1, at: daysAgo(1), by: null, what: "Started" },
    ],
  };
  const figures = async (name = "How arch-desk is running") =>
    [...(await screen.findByRole("list", { name })).children].map((each) => each.textContent);
  const health = () =>
    within(screen.getByRole("list", { name: "Platform health" }))
      .getAllByRole("listitem")
      .map((each) => each.textContent);

  const openAs = (role: "administrator" | "operator") => {
    at("overview");
    return openApp(someone(role), {
      home: { get: () => Promise.resolve(aHome({ administrator: well })) },
      agents: { teams: () => Promise.resolve(theTeams()) },
    });
  };
  const stands = () => screen.getByRole("region", { name: "How things stand" });
  const more = (says: string) => userEvent.click(screen.getByText(says));

  it("shows speed, accuracy, uptime, health checks and the latest changes, and no designs", async () => {
    open(JORDAN, { administrator: well });
    expect(await figures()).toEqual([
      "Time to decision4 daysAverage, last 30 days",
      "Uptime99.9%Last 30 days",
      "Failed sign-ins0Last 24 hours",
      "AI budget usedUS$4.00This month, of US$50.00",
      "Users with access7Now",
    ]);
    expect(await figures("Activity")).toEqual([
      "Designs submitted6Last 7 days",
      "Signed decisions2Last 7 days",
      "Active AI reviews0Now, with 1 waiting",
      "Recorded AI spendUS$1.50Last 7 days",
    ]);
    expect(stands()).toHaveTextContent(
      "Platform operationalReviews are model-powered, on Haiku, against standards version 2. 6 of 6 health checks are good.",
    );
    expect(within(stands()).queryByRole("link")).toBeNull();
    expect(health()).toEqual([
      "AI modelHaiku, evaluatedConnected",
      "Review engineRunning model-powered reviews. Up 99.5%Running",
      expect.stringMatching(/^Standards sourceVersion 2 in use, synced .+Connected$/),
      "Review turnaround12 minutes on average. 8 of 9 within 30On time",
      "Sign-inNone failed in the last 24 hoursWorking",
      expect.stringMatching(/^BackupsLast restored cleanly .+Verified$/),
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
    const team = await screen.findByRole("list", { name: "AI agent team" });
    const chief = within(team).getByRole("link", { name: /Chief reviewer/ });
    expect(chief).toHaveAttribute("href", "#/agents/chief-architect");
    expect(chief).toHaveTextContent("Working");
    const security = within(team).getByRole("link", { name: /Security reviewer/ });
    expect(security).toHaveTextContent("Idle");
    expect(security).toHaveTextContent("Not evaluated");
    expect(within(team).getAllByRole("link")).toHaveLength(3);
    expect(screen.getByRole("list", { name: "Recent activity" })).toHaveTextContent(
      "Drafting D-0006",
    );
  });

  it("links an admin and an operator only to their own pages", async () => {
    const links = () =>
      screen.getAllByRole("link").flatMap((each) => each.getAttribute("href") ?? []);
    const { unmount } = openAs("administrator");
    expect((await rows("How arch-desk is running")).map(({ to }) => to)).toEqual([
      "#/settings/people",
      "#/settings/people",
    ]);
    expect(screen.queryByRole("list", { name: "AI agent team" })).toBeNull();
    expect(links().filter((to) => /agents|security|audit|decisions|model/.test(to))).toEqual([]);
    unmount();
    openAs("operator");
    expect((await rows("How arch-desk is running")).map(({ to }) => to)).toEqual([
      "#/security",
      "#/agents/cost",
    ]);
    expect(await screen.findByRole("list", { name: "AI agent team" })).toBeVisible();
    expect(links().filter((to) => /settings\/people|connections|audit|decisions/.test(to))).toEqual(
      [],
    );
  });

  describe("for an admin", () => {
    const openAdmin = (over: Partial<typeof well> = {}) => {
      at("overview");
      openApp(someone("administrator"), {
        home: { get: () => Promise.resolve(aHome({ administrator: { ...well, ...over } })) },
      });
    };
    const needs = async () =>
      within(await screen.findByRole("list", { name: "Needs you" }))
        .getAllByRole("listitem")
        .map((each) => each.textContent);

    it("leads with what to do, and shows platform changes in place of reviews", async () => {
      openAdmin({
        away: { count: 2, days: 90 },
        backups: { checkedAt: daysAgo(3), late: true },
        rules: { repo: "acme/rules", branch: "main", lastSyncedAt: daysAgo(1), syncFailed: true },
        // A model is the operator's to evaluate, so it isn't asked of an admin.
        model: { ...well.model, untested: ["Sonnet"] },
      });
      expect(await needs()).toEqual([
        expect.stringContaining("The last sync of your standards failed"),
        expect.stringContaining("The daily backup is late"),
        expect.stringContaining("2 people not active for 90 days"),
      ]);
      expect(screen.getByRole("list", { name: "Recent platform changes" })).toHaveTextContent(
        "Added Tom Baker",
      );
      expect(screen.queryByText("Drafting D-0006")).toBeNull();
      expect(screen.queryByText("Designs submitted")).toBeNull();
      expect(await figures()).toEqual([
        "Users with access7Now",
        "Not active lately2For 90 days or more",
        "Failed sign-ins0Last 24 hours",
        "Uptime99.9%Last 30 days",
      ]);
    });

    it("says when there's nothing to do", async () => {
      openAdmin();
      expect(await screen.findByText("Nothing right now.")).toBeVisible();
    });

    it("leads with what stops every review", async () => {
      openAdmin({ rules: null, inUse: null });
      expect((await needs())[0]).toContain("No standards source is connected");
      expect(
        screen.getByRole("link", { name: "No standards source is connected" }),
      ).toHaveAttribute("href", "#/connections");
    });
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
          names: ["Haiku"],
          tested: false,
          untested: ["Haiku", "Sonnet"],
          writingHelp: null,
          ran: null,
        },
        rules: null,
        inUse: null,
        backups: { checkedAt: null, late: true },
        changes: [],
      },
    });
    expect(await figures()).toEqual([
      "Time to decisionNot available1 signed in 30 days. It needs 3",
      "UptimeNot availableIt needs a day of running",
      "Failed sign-ins0Last 24 hours",
      "AI budget usedUS$4.00This month, of US$50.00",
      "Users with access1Now",
    ]);
    expect(within(stands()).getByRole("link", { name: "Open Connections" })).toHaveAttribute(
      "href",
      "#/connections",
    );
    await more("2 more things to look at");
    const look = await rows("Needs a look");
    expect(look.map((each) => each.to)).toEqual(["#/settings/model", "#/settings/model"]);
    expect(look[0]?.says).toContain("isn't running");
    expect(look[1]?.says).toContain("2 models not evaluated");
    expect(health()).toEqual([
      "Review engineIt hasn't checked inNot running",
      "Standards sourceNothing connected yetNot connected",
      "BackupsNone restored and checked yetNot verified",
      "AI modelConfigured for HaikuNot known",
      "Review turnaround0 reviews in 30 days, and it needs 3Not enough data",
      "Sign-inNone failed in the last 24 hoursWorking",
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
        rules: { repo: "acme/rules", branch: "main", lastSyncedAt: null, syncFailed: false },
        inUse: null,
      },
    });
    const [speed, up] = await figures();
    expect(speed).toContain("Under an hour");
    expect(up).toMatch(/^Uptime100%Since \d/);
    expect(stands()).toHaveTextContent("No standards are published yet");
    await more("2 more things to look at");
    const look = await rows("Needs a look");
    expect(look[0]?.says).toContain("The AI model isn't connected");
    expect(look[1]?.says).toContain("1 model not evaluated");
    expect(screen.getByText("None published, not synced yet")).toBeVisible();
    expect(screen.getByText("Not connected")).toBeVisible();
    expect(screen.getByText("Slow")).toBeVisible();
  });

  it("says when built-in checks answer reviews, and never calls that a working model", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        model: {
          ...well.model,
          practice: true,
          ran: { by: "Built-in rule checks", at: daysAgo(0) },
        },
      },
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: /AI model not connected/ }),
    ).toHaveTextContent("Platform operational · AI model not connected");
    expect(stands()).toHaveTextContent("Model-powered reviews are unavailable. 5 of 6");
    expect(health()[0]).toBe("AI modelConfigured for HaikuNot connected");
  });

  it("says a model helps people write while built-in checks answer the reviews", async () => {
    open(JORDAN, {
      administrator: {
        ...well,
        model: {
          ...well.model,
          ...{ practice: true, writingHelp: "Haiku" },
          ran: { by: "Built-in rule checks", at: daysAgo(0) },
        },
      },
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: /AI model on writing help only/ }),
    ).toBeVisible();
    expect(stands()).toHaveTextContent(
      "Haiku helps people write their designs. Built-in rule checks are answering reviews.",
    );
    expect(health()[0]).toBe("AI modelHaiku, for writing onlyWriting help only");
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
      // Nobody here can open a design, so there's no link to one.
      expect(dialog.queryByRole("link")).toBeNull();
      get.mockResolvedValue(aHome({ administrator: well }));
      await user.click(dialog.getByRole("button", { name: "Mark as handled" }));
      expect(handled).toHaveBeenCalledWith("a-1");
      expect(await screen.findByText("Platform operational")).toBeVisible();
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("leads to where to look, and says why it couldn't be handled", async () => {
      const { user } = withAlerts(() => Promise.reject(new ApiError(404, "It has closed.")));
      expect(await screen.findByText("12 failed in the last 24 hours")).toBeVisible();
      await more("1 more thing to look at");
      await user.click(screen.getByRole("button", { name: /sign-ins have jumped/ }));
      expect(screen.getByRole("link", { name: "Open Security" })).toHaveAttribute(
        "href",
        "#/security",
      );
      await user.click(screen.getByRole("button", { name: "Mark as handled" }));
      expect(await screen.findByText("It has closed.")).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
