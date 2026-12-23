import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Changes, type RulesApi, type Standards } from "../api";
import { at, openApp, someone } from "../test-utils/open";
import { aRule, openedRule } from "../test-utils/rules-and-models";

const row = (id: string, reviews: number, brokenThisMonth = 0, over = {}) => ({
  ...aRule(id, over),
  reviews,
  brokenThisMonth,
});
const IN_USE = { number: 1, commit: "a".repeat(40), publishedBy: "Mei Tanaka", publishedAt: null };
const standards = (over: Partial<Standards> = {}): Standards => ({
  ...{ repo: "example-org/rules", branch: "main", lastSyncedAt: "2026-12-05T01:00:00.000Z" },
  ...{ inUse: IN_USE, waiting: null },
  rules: [
    row("STD-950", 0),
    row("STD-951", 4, 2, { name: "Windows are shut", owner: "Night staff" }),
    row("PAT-950", 1, 1, { type: "pattern", text: "Use the approved lock." }),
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

const MEI = someone("rules_owner");
const open = (rules: Partial<RulesApi>, me = MEI, path = "standards") => {
  at(path);
  return { user: userEvent.setup(), ...openApp(me, { rules }) };
};
const load = (over: Partial<Standards> = {}) => ({
  standards: () => Promise.resolve(standards(over)),
});
const names = () =>
  within(screen.getByRole("list", { name: "Rules in use" }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("b")?.textContent);

describe("Standards", () => {
  it("shows the repo, the version, and how each rule has gone, most used first", async () => {
    open(load());
    const strip = await screen.findByRole("region", { name: "Where the rules come from" });
    expect(strip).toHaveTextContent("example-org/rules");
    expect(strip).toHaveTextContent("Version 1");
    expect(within(strip).getByRole("link", { name: "Connection settings" })).toHaveAttribute(
      "href",
      "#/settings/rules",
    );
    expect(names()).toEqual(["Windows are shut", "Rule PAT-950", "Rule STD-950"]);
    const [most, once, never] = screen.getAllByRole("listitem").slice(-3);
    expect(most).toHaveTextContent(
      "owned by Night staffUsed in 4 reviewsBroken 2 times this month",
    );
    expect(once).toHaveTextContent("Used in 1 reviewBroken once this month");
    expect(never).toHaveTextContent("Never usedCheck it");
    expect(screen.getByText("1 rule has never been used in a review.")).toBeVisible();
  });

  it("finds a rule by its type or its words", async () => {
    const { user } = open(load());
    await user.click(await screen.findByRole("button", { name: "Patterns 1" }));
    expect(names()).toEqual(["Rule PAT-950"]);
    await user.click(screen.getByRole("button", { name: "All rules 3" }));
    const search = screen.getByRole("searchbox", { name: "Search the rules" });
    await user.type(search, "night STAFF");
    expect(names()).toEqual(["Windows are shut"]);
    await user.type(search, "zzz");
    expect(screen.getByText("No rule matches that.")).toBeVisible();
  });

  it("doesn't ask anyone to check unused rules before any review", async () => {
    open(load({ rules: [row("STD-950", 0)] }));
    expect(await screen.findByText("Never used")).toBeVisible();
    expect(screen.queryByText("Check it")).toBeNull();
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
    expect(within(panel).getByText("Breaks it")).toBeVisible();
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
          ...{ openReviews: null, strength: "should", reviews: 0, brokenThisMonth: 0 },
        }),
      );
    open({ ...load(), rule }, MEI, "standards/STD-950");
    const panel = await screen.findByRole("dialog", { name: "Standard" });
    expect(panel).toHaveTextContent("Should");
    expect(panel).toHaveTextContent("No reviews yet");
    expect(panel).toHaveTextContent("Not broken");
    expect(panel).not.toHaveTextContent("Open now in");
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

  it("only tells an architect that it's waiting", async () => {
    open(
      load({ waiting: { ...waiting, added: 0, changed: 0, removed: 0 } }),
      someone("named_architect"),
    );
    const strip = await screen.findByRole("region", { name: "Version 2 is waiting" });
    expect(strip).toHaveTextContent("waiting for a rules ownerNo rule is different.");
    expect(within(strip).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: "Connection settings" })).toBeNull();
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
    open(load({ waiting: broken }));
    expect(await screen.findByText("Version 2 has 2 problems")).toBeVisible();
    expect(screen.getByRole("link", { name: "See the problems" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "See what changed" })).toBeNull();
  });
});

describe("with nothing in use", () => {
  it("says what has to happen first", async () => {
    const none = { inUse: null, rules: [], lastSyncedAt: null };
    const { unmount } = open(load({ ...none, repo: null, branch: null }));
    expect(await screen.findByRole("region", { name: "No rules yet." })).toHaveTextContent(
      "once an administrator connects it",
    );
    expect(screen.queryByRole("region", { name: "Where the rules come from" })).toBeNull();
    unmount();
    open(load({ ...none, waiting: { ...waiting, changed: 0, removed: 0 } }));
    expect(await screen.findByRole("region", { name: "No rules in use yet." })).toBeVisible();
    expect(screen.getByText("None yet")).toBeVisible();
    expect(screen.getByText("Not yet")).toBeVisible();
  });

  it("says when the rules won't load", async () => {
    open({ standards: () => Promise.reject(new ApiError(0, "We couldn't reach the server.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't reach the server");
  });
});
