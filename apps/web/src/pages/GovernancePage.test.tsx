import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type DecisionsApi, type Me, type RulesApi } from "../api";
import { aCondition, anException, aProgress, aRow, fakeDecisions } from "../test-utils/decisions";
import { at, holding, openApp, someone } from "../test-utils/open";
import { aCoverage, aRule } from "../test-utils/rules-and-models";
import { quarters } from "./governance/periods";

const GRACE = someone("chief_architect");
const row = (id: string, findings: number) => ({
  ...aRule(id),
  exceptions: [],
  coverage: aCoverage({ findings, designs: findings }),
});
const standards =
  (rules: ReturnType<typeof row>[]): RulesApi["standards"] =>
  () =>
    Promise.resolve({
      ...{ repo: "example-org/rules", branch: "main", repoLink: null, waiting: null },
      ...{ lastSyncedAt: null, lastTriedAt: null, lastProblem: null },
      inUse: {
        ...{ number: 1, commit: "a".repeat(40), commitLink: "https://git.example/c" },
        ...{ publishedBy: null, publishedAt: null },
      },
      rules,
    });
const open = (over: Partial<DecisionsApi> = {}, me: Me = GRACE, rules = [row("STD-950", 1)]) => {
  at("governance");
  openApp(me, { decisions: fakeDecisions(over), rules: { standards: standards(rules) } });
  return userEvent.setup();
};
const none = () => Promise.resolve([]);
const links = async (list: string) =>
  within(await screen.findByRole("list", { name: list }))
    .getAllByRole("link")
    .map((each) => each.getAttribute("href"));

// Only the date: the page's own timers have to run.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T02:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Governance", () => {
  it("answers first, and each item opens its own record", async () => {
    open(
      {
        conditions: () =>
          Promise.resolve([
            aCondition({ state: "late", daysLeft: -3, decisionId: "DR-0007" }),
            aCondition({ n: 2 }),
          ]),
        exceptions: () =>
          Promise.resolve([
            anException(),
            anException({ id: "E-0002", state: "ended", daysLeft: -2, endsOn: "2026-12-22" }),
            anException({ id: "E-0003", state: "current", daysLeft: 80, endsOn: "2027-03-14" }),
            anException({ id: "E-0004", state: "closed" }),
          ]),
      },
      GRACE,
      [row("STD-950", 1), row("STD-951", 4), row("STD-952", 0)],
    );
    const says = await screen.findByText(/overdue, /);
    expect(says).toHaveTextContent(
      "1 condition is overdue, 1 exception has expired, 1 exception expires within a month.",
    );
    expect(says.closest(".gov-verdict")).toHaveTextContent("Needs attention");
    // What's late, then what has ended, then what's coming.
    expect((await links("Needs you")).slice(0, 2)).toEqual([
      "#/decisions/DR-0007",
      "#/decisions/E-0002",
    ]);
    expect(await links("Needs you")).toContain("#/decisions/E-0001");
    expect(screen.getByText(/1 more exception to expire later\./)).toBeVisible();
    expect(await links("Rules designs miss most")).toEqual([
      "#/standards/STD-951",
      "#/standards/STD-950",
    ]);
  });

  it("opens up a long list here, because no other page has it", async () => {
    const late = Array.from({ length: 7 }, (_, n) =>
      aCondition({ state: "late", daysLeft: -3, n: n + 1 }),
    );
    const user = open({ conditions: () => Promise.resolve(late), exceptions: none });
    expect(await links("Needs you")).toHaveLength(3);
    await user.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(await links("Needs you")).toHaveLength(7);
    expect(screen.queryByRole("button", { name: "Show all 7" })).toBeNull();
  });

  it("says it's in control when nothing is late or about to end", async () => {
    open({ conditions: none, exceptions: none }, GRACE, [row("STD-950", 0)]);
    expect(await screen.findByText("In control")).toBeVisible();
    expect(await screen.findByText("Nothing right now.")).toBeVisible();
    expect(await screen.findByText(/No design has an open finding/)).toBeVisible();
  });

  it("gives the next step before anything is signed", async () => {
    open(
      { conditions: none, exceptions: none, signed: none },
      holding("chief_architect", "administrator"),
      [],
    );
    expect(await screen.findByRole("link", { name: "Check who can sign" })).toHaveAttribute(
      "href",
      "#/settings/people",
    );
    expect(screen.getByText(/Nothing has been signed yet/)).toBeVisible();
    expect(screen.queryByText("In control")).toBeNull();
    expect(screen.queryByRole("link", { name: /^Download/ })).toBeNull();
  });

  it("shows risk and audit no rules, because they can't open one", async () => {
    open({}, someone("risk_audit"));
    expect(await screen.findByRole("list", { name: "To follow up" })).toBeVisible();
    expect(screen.queryByRole("region", { name: /^Rules designs/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Check who can sign" })).toBeNull();
  });

  it("claims nothing when a list won't load", async () => {
    open({ conditions: () => Promise.reject(new ApiError(500, "No answer.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("No answer.");
    expect(screen.queryByText("In control")).toBeNull();
    expect(screen.queryByText("Nothing right now.")).toBeNull();
  });
});

describe("for a chief architect", () => {
  it("shows designs that are stuck, then sent back, then moving", async () => {
    open({
      conditions: none,
      exceptions: none,
      progress: () =>
        Promise.resolve([
          aProgress({
            ...{ id: "D-0011", name: "Fraud scoring", answerIn: null, dueOn: null },
            status: { key: "changes", says: "Changes requested" },
            sentBack: { by: "Alex Reid", at: "2026-12-23T01:00:00Z", reasons: "Name an owner." },
          }),
          aProgress(),
          aProgress({
            ...{ id: "D-0010", name: "Travel claims", days: 9, answerIn: -2 },
            stuck: { kind: "slow", reason: "It's been here for 9 days." },
          }),
        ]),
    });
    const list = await screen.findByRole("list", { name: "Designs in progress" });
    const [first, second, third] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Travel claims");
    expect(first).toHaveTextContent("9 days here");
    expect(first).toHaveTextContent("Decision late");
    expect(second).toHaveTextContent("Alex Reid: Name an owner.");
    expect(second).toHaveTextContent("Sent back");
    expect(third).toHaveTextContent("Awaiting decision");
    // They can't open one, so there's no link that would fail.
    expect(within(list).queryByRole("link")).toBeNull();
    expect(screen.getByText("1 design is stuck.")).toBeVisible();
    expect(screen.getByText("Needs attention")).toBeVisible();
  });

  it("doesn't ask for them on behalf of risk and audit", async () => {
    const progress = vi.fn<DecisionsApi["progress"]>(none);
    open({ progress }, someone("risk_audit"));
    expect(await screen.findByRole("list", { name: "Recent decisions" })).toBeVisible();
    expect(screen.queryByText("Designs in progress")).toBeNull();
    expect(progress).not.toHaveBeenCalled();
  });

  const inUse = {
    ...{ number: 1, commit: "a".repeat(40), commitLink: null, publishedBy: null },
    publishedAt: null,
  };
  const waiting = {
    ...{ number: 2, status: "loaded", loadedBy: "Jordan Lee", loadedAt: "2026-12-23T01:00:00Z" },
    ...{ problems: 0, added: 3, changed: 1, removed: 0 },
  };
  const withRules = (rules: ReturnType<typeof row>[], over: object = {}) => {
    at("governance");
    openApp(GRACE, {
      decisions: fakeDecisions({ conditions: none, exceptions: none }),
      rules: {
        standards: async () => ({ ...(await standards(rules)()), inUse, ...over }),
      },
    });
    return userEvent.setup();
  };

  it("puts new rules to publish first", async () => {
    withRules([], { waiting });
    const list = await screen.findByRole("list", { name: "Needs you" });
    expect(list).toHaveTextContent("Version 2 of the rules");
    expect(list).toHaveTextContent("3 new, 1 changed");
    expect(list).toHaveTextContent("Ready to publish");
  });

  it("shows each decision's reasons, how each team is going, and copies a summary", async () => {
    const user = withRules([row("STD-950", 2)]);
    const recent = await screen.findByRole("list", { name: "Recent decisions" });
    expect(within(recent).getAllByText("It meets every rule.")).toHaveLength(2);
    expect(screen.getByRole("list", { name: "How teams are going" })).toHaveTextContent(
      "2 signed · 2 approved first time",
    );
    const figures = screen.getByRole("list", { name: "This quarter" });
    expect(figures).toHaveTextContent("Time to decide2 days");
    await user.click(await screen.findByRole("button", { name: "Copy a summary" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeVisible();
    const copied = await navigator.clipboard.readText();
    expect(copied).toContain("Signed this quarter: 2 (2 approved, 0 rejected)");
    expect(copied).toContain("Rule STD-950: 2 findings");
  });

  it("says which rules designs never mention only when a review could tell", async () => {
    const seen = (id: string, over: object) => ({ ...row(id, 0), coverage: aCoverage(over) });
    withRules([
      seen("STD-951", { supplied: 2, unclear: 2 }),
      seen("STD-952", { supplied: 2, compliant: 2 }),
    ]);
    expect(await links("Rules designs never mention")).toEqual(["#/standards/STD-951"]);
  });

  it("doesn't blame every rule when only the built-in checks ran", async () => {
    withRules([{ ...row("STD-951", 0), coverage: aCoverage({ supplied: 2, unclear: 2 }) }]);
    expect(await screen.findByText(/the built-in checks can't tell/)).toBeVisible();
  });
});

describe("the auditor pack", () => {
  const signed = () =>
    Promise.resolve([
      aRow("DR-0002", "Policy search", "signed"),
      aRow("DR-0001", "Policy search", "superseded"),
    ]);

  it("downloads a quarter in one click, or the dates someone picks", async () => {
    const user = open({ signed });
    expect(await screen.findByRole("link", { name: "Download 2 decisions" })).toHaveAttribute(
      "href",
      "/api/work/decisions/auditor-pack?from=2026-10-01&to=2026-12-31",
    );
    const period = screen.getByRole("combobox", { name: "Period" });
    await user.selectOptions(period, "July to September 2026 (0)");
    expect(screen.getByText("No decision was signed in that period.")).toBeVisible();
    await user.selectOptions(period, "Choose the dates");
    expect(screen.getByText("Pick a first and a last day.")).toBeVisible();
    await user.type(screen.getByLabelText("First day"), "2026-12-18");
    await user.type(screen.getByLabelText("Last day"), "2026-12-01");
    expect(screen.getByText("The first day has to come before the last.")).toBeVisible();
    await user.clear(screen.getByLabelText("Last day"));
    await user.type(screen.getByLabelText("Last day"), "2026-12-18");
    expect(screen.getByRole("link", { name: "Download 2 decisions" })).toHaveAttribute(
      "href",
      "/api/work/decisions/auditor-pack?from=2026-12-18&to=2026-12-18",
    );
  });

  it("counts quarters by the date in Sydney, across a year's end", () => {
    // It's already 1 January there.
    expect(quarters(new Date("2026-12-31T14:00:00Z")).slice(0, 2)).toEqual([
      { from: "2027-01-01", to: "2027-03-31", label: "January to March 2027" },
      { from: "2026-10-01", to: "2026-12-31", label: "October to December 2026" },
    ]);
  });
});
