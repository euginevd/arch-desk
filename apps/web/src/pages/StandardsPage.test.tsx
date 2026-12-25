import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ApiError,
  type Changes,
  type Coverage,
  type Rule,
  type RulesApi,
  type Standards,
} from "../api";
import { at, holding, openApp, someone } from "../test-utils/open";
import { aCoverage, aRule, aVersion, openedRule } from "../test-utils/rules-and-models";

const row = (id: string, coverage: Partial<Coverage> = {}, over: Partial<Rule> = {}) => ({
  ...aRule(id, over),
  exceptions: [] as Standards["rules"][number]["exceptions"],
  coverage: aCoverage(coverage),
});
const IN_USE = {
  ...{ number: 1, commit: "a1b2c3d4".repeat(5), publishedBy: "Mei Tanaka" },
  commitLink: "https://git.example/example-org/rules/commit/a1b2c3d4",
  publishedAt: "2026-12-05T02:00:00.000Z",
};
const standards = (over: Partial<Standards> = {}): Standards => ({
  ...{ repo: "example-org/rules", branch: "main", lastSyncedAt: "2026-12-05T01:00:00.000Z" },
  ...{ repoLink: "https://git.example/example-org/rules", inUse: IN_USE, waiting: null },
  ...{ lastTriedAt: "2026-12-05T01:00:00.000Z", lastProblem: null },
  rules: [
    row("STD-950"),
    row(
      "STD-951",
      {
        ...{ supplied: 4, compliant: 1, nonCompliant: 2, notAssessed: 1 },
        ...{ findings: 3, findingsThisMonth: 2, designs: 2 },
      },
      { name: "Windows are shut", owner: "Night staff" },
    ),
    row(
      "PAT-950",
      { supplied: 1, unclear: 1 },
      { type: "pattern", text: "Use the approved lock.", name: "Approved lock" },
    ),
  ],
  ...over,
});
const waiting = {
  ...{ number: 2, status: "draft", loadedBy: "Jordan Lee", loadedAt: "2026-12-05T01:00:00.000Z" },
  ...{ problems: 0, added: 1, changed: 1, removed: 1 },
};
const changes: Changes = {
  ...{ from: 1, to: 2 },
  added: [aRule("PRI-950", { type: "principle", name: "Say who's home" })],
  changed: [
    {
      before: aRule("STD-950", { forProject: "Fit locks." }),
      after: aRule("STD-950", { text: "Every door and gate is locked." }),
    },
  ],
  removed: [aRule("STD-951", { name: "Windows are shut", text: "See [STD-950](std-950.md)." })],
};

const MEI = someone("lead_reviewer");
const open = (rules: Partial<RulesApi>, me = MEI, path = "standards") => {
  at(path);
  return { user: userEvent.setup(), ...openApp(me, { rules }) };
};
const load = (over: Partial<Standards> = {}) => ({
  standards: () => Promise.resolve(standards(over)),
  // The library reads its other pages too.
  pages: () => Promise.resolve([]),
});
const names = () =>
  within(screen.getByRole("table", { name: "Rules in use" }))
    .getAllByRole("rowheader")
    .map((each) => within(each).getByRole("link").textContent);

describe("Standards", () => {
  it("shows the source, its commit and sync, and how designs measure up to each rule", async () => {
    const { user } = open(load());
    const strip = await screen.findByRole("region", { name: "Standards source" });
    expect(within(strip).getByRole("link", { name: "example-org/rules" })).toHaveAttribute(
      "href",
      "https://git.example/example-org/rules",
    );
    expect(strip).toHaveTextContent("Version 1Commit a1b2c3d");
    expect(within(strip).getByRole("link", { name: "a1b2c3d" })).toHaveAttribute(
      "href",
      IN_USE.commitLink,
    );
    expect(strip).toHaveTextContent("By Mei Tanaka");
    expect(within(strip).getByText("Synced")).toBeVisible();

    expect(screen.getAllByRole("columnheader").map((each) => each.textContent)).toEqual([
      "Rule",
      "Owner",
      "Review coverage",
      "Findings",
    ]);
    // The most findings lead, then what's been reviewed most.
    // Everything, then principles, standards and patterns, always in that order. This version has no principles.
    expect(screen.getAllByRole("tab").map((each) => each.textContent)).toEqual([
      ...["All3", "Principles0", "Standards2", "Patterns1"],
    ]);
    expect(names()).toEqual(["Windows are shut", "Approved lock", "Rule STD-950"]);
    const [, most, , never] = screen.getAllByRole("row");
    expect(most).toHaveTextContent(
      "Assessed in 3 of 4 reviews1 compliant, 2 non-compliant, 1 not assessed",
    );
    expect(most).toHaveTextContent(
      "2 non-conformance findings this month3 in all, in 2 designsRecurring",
    );
    expect(never).toHaveTextContent("Not reviewed yet0");
    await user.click(screen.getByRole("tab", { name: /^Patterns/ }));
    expect(screen.getAllByRole("row")[1]).toHaveTextContent(
      "Assessed in 1 of 1 review1 unclear from the design0",
    );
    await user.click(screen.getByRole("tab", { name: /^Principles/ }));
    expect(screen.getByText("This version has no principles.")).toBeVisible();
  });

  it("only says it's synced when the last sync worked", async () => {
    open(load({ lastProblem: "GitHub isn't taking more calls for now. Try later." }));
    const strip = await screen.findByRole("region", { name: "Standards source" });
    expect(strip).toHaveTextContent("Last sync failed");
    expect(strip).toHaveTextContent("GitHub isn't taking more calls");
    expect(within(strip).queryByText("Synced")).toBeNull();
  });

  it("finds a rule by its type, domain, owner, outcome or words", async () => {
    const { user } = open(load());
    await user.click(await screen.findByRole("tab", { name: /^Patterns/ }));
    expect(names()).toEqual(["Approved lock"]);
    await user.click(screen.getByRole("tab", { name: /^Standards/ }));

    const owner = screen.getByRole("combobox", { name: "Owner" });
    await user.selectOptions(owner, "Night staff");
    expect(names()).toEqual(["Windows are shut"]);
    await user.selectOptions(owner, "");

    const outcome = screen.getByRole("combobox", { name: "Assessment outcome" });
    await user.selectOptions(outcome, "Recurring non-compliance");
    expect(names()).toEqual(["Windows are shut"]);
    await user.selectOptions(outcome, "Not assessed");
    expect(names()).toEqual(["Windows are shut", "Rule STD-950"]);
    await user.selectOptions(outcome, "");

    await user.selectOptions(screen.getByRole("combobox", { name: "Domain" }), "Everything else");
    expect(names()).toHaveLength(2);

    const search = screen.getByRole("searchbox", { name: "Search the rules" });
    await user.type(search, "night STAFF");
    expect(names()).toEqual(["Windows are shut"]);
    await user.type(search, "zzz");
    expect(screen.getByText("No standard matches that.")).toBeVisible();
  });

  it("opens one rule in a side panel, in plain words", async () => {
    const rule = vi.fn(() =>
      Promise.resolve(
        openedRule("STD-951", {
          text: "Shut them, see [STD-950](../standards/std-950.md) and [a page](https://x.example). **Now**, with `lock`.",
          forProject: "check at night.",
          openReviews: [
            {
              ...{ id: "r-1", status: "drafted", broken: true },
              design: { id: "d-1", name: "Member portal", version: 1 },
            },
          ],
        }),
      ),
    );
    const { user } = open({ ...load(), rule }, someone("named_architect"));
    await user.click(await screen.findByRole("link", { name: /Windows are shut/ }));
    const panel = await screen.findByRole("dialog", { name: "Standard" });
    expect(rule).toHaveBeenCalledWith("STD-951");
    expect(panel).toHaveTextContent("Shut them, see STD-950 and a page. Now, with lock.");
    expect(within(panel).getByRole("link", { name: "STD-950" })).toHaveAttribute(
      "href",
      "#/standards/STD-950",
    );
    // The repo's words never set where a link goes.
    expect(within(panel).queryByRole("link", { name: "a page" })).toBeNull();
    expect(within(panel).getByText("Must")).toBeVisible();
    expect(within(panel).getByText("An open door lets anyone in.")).toBeVisible();
    expect(within(panel).getByText("Check at night.")).toBeVisible();
    expect(within(panel).getByRole("link", { name: "Member portal" })).toHaveAttribute(
      "href",
      "#/designs/d-1",
    );
    expect(within(panel).getByText("Non-compliant")).toBeVisible();
    expect(within(panel).getByRole("link", { name: "standards/std-951.md" })).toHaveAttribute(
      "href",
      "https://git.example/STD-951",
    );
    await user.click(within(panel).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("leaves out the open reviews for someone who can't open designs", async () => {
    const rule = () =>
      Promise.resolve(
        openedRule("STD-950", {
          ...{ openReviews: null, strength: "should" },
        }),
      );
    open({ ...load(), rule }, MEI, "standards/STD-950");
    const panel = await screen.findByRole("dialog", { name: "Standard" });
    expect(panel).toHaveTextContent("Should");
    expect(panel).toHaveTextContent("No reviews yet");
    expect(panel).toHaveTextContent("Findings0");
    expect(panel).not.toHaveTextContent("Open now in");
  });

  it("follows a rule's findings to the records they're on", async () => {
    const rule = () =>
      Promise.resolve(
        openedRule("STD-951", {
          coverage: aCoverage({
            ...{ supplied: 2, compliant: 1, nonCompliant: 1 },
            ...{ findings: 1, designs: 1 },
          }),
          findings: [
            {
              ...{ finding: "F-03", level: "high", status: "open", standards: 1 },
              decision: { id: "DR-0004", status: "signed", at: "2026-12-05T01:00:00.000Z" },
              design: { name: "Member portal", version: 2 },
            },
          ],
        }),
      );
    open({ ...load(), rule }, someone("lead_reviewer"), "standards/STD-951");
    const panel = await screen.findByRole("dialog", { name: "Standard" });
    expect(panel).toHaveTextContent("2 of 2: 1 compliant, 1 non-compliant");
    expect(panel).toHaveTextContent("1 non-conformance finding in 1 design, 0 this month");
    expect(within(panel).getByRole("link", { name: "Member portal" })).toHaveAttribute(
      "href",
      "#/decisions/DR-0004",
    );
    expect(panel).toHaveTextContent("Design version 2, standards version 1.");
  });

  it("says when a rule isn't there, or has no open review", async () => {
    const { unmount } = open(
      { ...load(), rule: () => Promise.reject(new ApiError(404, "No such rule in use.")) },
      MEI,
      "standards/STD-999",
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("No such rule in use.");
    unmount();
    open(
      { ...load(), rule: () => Promise.resolve(openedRule("STD-950")) },
      MEI,
      "standards/STD-950",
    );
    expect(await screen.findByText("No open review")).toBeVisible();
  });
});

describe("a new version", () => {
  it("shows a rules owner what changed, and is used only once they publish it", async () => {
    let now = standards({ waiting });
    const publish = vi.fn(() => {
      now = standards({ inUse: { ...IN_USE, number: 2 } });
      return Promise.resolve();
    });
    const { user } = open({
      standards: () => Promise.resolve(now),
      changes: () => Promise.resolve(changes),
      publish,
    });
    const strip = await screen.findByRole("region", { name: "Version 2 is waiting" });
    expect(strip).toHaveTextContent(
      "Version 2 is ready to check1 rule added, 1 changed, 1 removed.",
    );
    expect(strip).toHaveTextContent("Reviews use 1 until then.");
    await user.click(within(strip).getByRole("button", { name: "See what changed" }));
    const panel = await screen.findByRole("dialog", { name: "Version 2" });
    const items = (await within(panel).findAllByRole("listitem")).map((item) => item.textContent);
    expect(items[0]).toContain("RemovedStandard: Windows are shutSTD-951See STD-950.");
    expect(within(panel).queryByRole("link")).toBeNull();
    expect(items[1]).toContain(
      "RuleBefore: Every door is locked.After: Every door and gate is locked.",
    );
    expect(items[1]).toContain("For a projectBefore: Fit locks.After: Taken out");
    expect(items[1]).not.toContain("Owner");
    expect(items[2]).toContain("AddedPrinciple: Say who's home");
    expect(publish).not.toHaveBeenCalled();
    await user.click(within(panel).getByRole("button", { name: "Publish version 2" }));
    expect(publish).toHaveBeenCalledWith(2);
    expect(await screen.findByText("Published rules version 2.")).toBeVisible();
    expect(screen.queryByRole("region", { name: "Version 2 is waiting" })).toBeNull();
  });

  it("keeps the panel open when publishing fails", async () => {
    const { user } = open({
      ...load({ waiting }),
      changes: () => Promise.resolve({ ...changes, from: null }),
      publish: () => Promise.reject(new ApiError(409, "Version 2 is already in use.")),
    });
    await user.click(await screen.findByRole("button", { name: "See what changed" }));
    expect(await screen.findByRole("heading", { name: "The first version" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Publish version 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already in use");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("isn't a reviewer's to see: a link to a rule opens it in the library", async () => {
    open(load({ waiting }), someone("named_architect"));
    expect(await screen.findByRole("heading", { name: "Architecture library" })).toBeVisible();
    expect(await screen.findByText("Windows are shut")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Version 2/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Versions" })).toBeNull();
  });

  it("points a rules owner to the problems when it has some", async () => {
    const broken = {
      ...waiting,
      status: "broken",
      problems: 2,
      added: null,
      changed: null,
      removed: null,
    };
    const versions = [
      aVersion(2, {
        status: "broken",
        problems: [
          "standards/std-950.md: The id STD-950 is already used by standards/a.md.",
          "There are no rule files in principles/, standards/ or patterns/.",
        ],
      }),
      aVersion(1),
    ];
    const setUp = () => Promise.resolve({ connection: null, versions, inUse: 1 });
    const { user } = open({ ...load({ waiting: broken }), setUp });
    expect(await screen.findByText("Version 2 has 2 problems")).toBeVisible();
    expect(screen.queryByRole("button", { name: "See what changed" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "See the problems" }));
    const panel = await screen.findByRole("dialog", { name: "Versions" });
    const card = await within(panel).findByRole("region", { name: "Version 2 has 2 problems" });
    const [first, second] = within(card).getAllByRole("listitem");
    expect(within(first as HTMLElement).getByText("standards/std-950.md")).toBeVisible();
    expect(first).toHaveTextContent("The id STD-950 is already used");
    expect(second).toHaveTextContent(/^There are no rule files/);
  });

  it("lists every version loaded, and who published it", async () => {
    const versions = [
      aVersion(2, { publishedBy: "Mei Tanaka", publishedAt: "2026-12-05T02:00:00.000Z" }),
      aVersion(1, { status: "superseded" }),
    ];
    const setUp = () => Promise.resolve({ connection: null, versions, inUse: 2 });
    const { user } = open({ ...load(), setUp });
    await user.click(await screen.findByRole("button", { name: "Versions" }));
    const list = await screen.findByRole("list", { name: "Every version" });
    await waitFor(() => {
      expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    });
    const [now, before] = within(list).getAllByRole("listitem");
    expect(now).toHaveTextContent(/^Version 2.*Published by Mei Tanaka.*In use$/);
    expect(before).toHaveTextContent(/^Version 1.*Replaced$/);
  });
});

describe("exceptions to a rule", () => {
  const exception = (id: string, designName: string, daysLeft = 12) => ({
    ...{ id, designName, team: { id: "claims", name: "Claims" }, riskOwner: null, daysLeft },
    ...{ endsOn: "2027-01-04", state: "ending" as const },
  });

  it("name who has one and when it ends, on the list and the rule", async () => {
    const list = ["Policy search", "Card orders", "Rooms"].map((name, i) =>
      exception(`E-000${String(i + 1)}`, name),
    );
    const { user } = open(
      {
        ...load({ rules: [{ ...row("STD-950"), exceptions: list }] }),
        rule: () => Promise.resolve(openedRule("STD-950", { exceptions: list })),
      },
      someone("lead_reviewer"),
    );
    const cell = (await screen.findByRole("link", { name: "Policy search" })).closest("td");
    expect(cell).toHaveTextContent("Until 4 Jan 2027");
    expect(cell).toHaveTextContent("and 1 more");
    await user.click(screen.getByRole("link", { name: "Rule STD-950" }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(await drawer.findByRole("link", { name: "Rooms" })).toHaveAttribute(
      "href",
      "#/decisions/E-0003",
    );
    expect(drawer.getAllByText(/Claims. Until 4 Jan 2027. No risk owner named/)).toHaveLength(3);
  });

  it("leave no column for someone who can't read them", async () => {
    open(load({ rules: [{ ...row("STD-950"), exceptions: null }] }));
    await screen.findByRole("table", { name: "Rules in use" });
    expect(screen.queryByRole("columnheader", { name: "Exceptions" })).toBeNull();
  });
});

describe("with nothing in use", () => {
  it("says what has to happen first", async () => {
    const none = { inUse: null, rules: [], lastSyncedAt: null, lastTriedAt: null };
    const { unmount } = open(load({ ...none, repo: null, branch: null }));
    expect(await screen.findByRole("region", { name: "No rules yet." })).toHaveTextContent(
      "once an admin connects them",
    );
    expect(screen.queryByRole("region", { name: "Standards source" })).toBeNull();
    unmount();
    open(load({ ...none, waiting: { ...waiting, changed: 0, removed: 0 } }));
    expect(await screen.findByRole("region", { name: "No rules in use yet." })).toBeVisible();
    expect(screen.getByText("None yet")).toBeVisible();
    expect(screen.getByText("Not yet")).toBeVisible();
    expect(screen.getByText("Not synced yet")).toBeVisible();
  });

  it("gives an admin the button for the next step, and nobody else", async () => {
    const none = { inUse: null, rules: [], lastSyncedAt: null, lastTriedAt: null };
    const jordan = holding("administrator", "lead_reviewer");
    const first = open(load({ ...none, repo: null, branch: null }), jordan);
    expect(await screen.findByRole("link", { name: "Connect your standards" })).toHaveAttribute(
      "href",
      "#/connections",
    );
    first.unmount();
    const next = open(load(none), jordan);
    expect(await screen.findByRole("link", { name: "Load the standards" })).toBeVisible();
    next.unmount();
    open(load({ ...none, repo: null, branch: null }));
    await screen.findByRole("region", { name: "No rules yet." });
    expect(screen.queryByRole("link", { name: "Connect your standards" })).toBeNull();
  });

  it("says when the rules won't load", async () => {
    open({ standards: () => Promise.reject(new ApiError(0, "We couldn't reach the server.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the server");
  });
});
