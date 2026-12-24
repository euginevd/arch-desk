import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError, type Connection, type RulesApi, type RulesSetUp } from "../../api";
import { at, openApp, someone } from "../../test-utils/open";
import { aRule, aVersion } from "../../test-utils/rules-and-models";

const INSTALL = "https://github.com/apps/an-app/installations/new";
const connection: Connection = {
  ...{ repo: "example-org/rules", branch: "main", access: "app", connectedBy: "Jordan Lee" },
  ...{
    connectedAt: "2026-12-05T01:00:00.000Z",
    lastSyncedAt: null,
    lastTriedAt: null,
    lastProblem: null,
  },
};
const NOTHING: RulesSetUp = { connection: null, versions: [], inUse: null, installUrl: INSTALL };
const JORDAN = someone("administrator");
const MEI = someone("rules_owner");

/** The section on a server that remembers what it's told. */
function open(start: Partial<RulesSetUp>, me = JORDAN, fakes: Partial<RulesApi> = {}) {
  const state = { ...NOTHING, ...start };
  const rules = {
    setUp: () => Promise.resolve({ ...state }),
    connect: vi.fn((repo: string, branch: string) => {
      state.connection = { ...connection, repo, branch };
      return Promise.resolve(state.connection);
    }),
    sync: vi.fn(() => {
      const version = aVersion(1, { status: "draft" });
      state.versions = [version];
      return Promise.resolve({ isNew: true, version });
    }),
    changes: vi.fn(() =>
      Promise.resolve({ from: null, to: 1, added: [aRule("STD-950")], changed: [], removed: [] }),
    ),
    publish: vi.fn((number: number) => {
      state.inUse = number;
      state.versions = [
        aVersion(number, { publishedBy: "Mei Tanaka", publishedAt: "2026-12-05T02:00:00.000Z" }),
      ];
      return Promise.resolve();
    }),
    ...fakes,
  };
  at("standards/connection");
  return { user: userEvent.setup(), rules, ...openApp(me, { rules }) };
}

describe("an administrator", () => {
  it("connects a repo for the first time and syncs it, and can publish what loads", async () => {
    const { user, rules } = open({});
    const repo = await screen.findByRole("textbox", { name: "GitHub repo" });
    expect(repo).toHaveValue("");
    expect(screen.queryByRole("textbox", { name: "Branch" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Use another branch" }));
    expect(screen.getByRole("textbox", { name: "Branch" })).toHaveValue("main");
    expect(screen.getByRole("textbox", { name: "Branch" })).toHaveFocus();
    // And back again, without what was typed.
    await user.type(screen.getByRole("textbox", { name: "Branch" }), "-next");
    await user.click(screen.getByRole("button", { name: "Use the main branch" }));
    expect(screen.queryByRole("textbox", { name: "Branch" })).toBeNull();
    expect(screen.getByRole("link", { name: "install the GitHub App" })).toHaveAttribute(
      "href",
      INSTALL,
    );
    expect(screen.getByRole("button", { name: "Connect" })).toBeDisabled();
    await user.type(repo, " example-org/rules ");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "main");

    const card = await screen.findByRole("region", { name: "Git repo" });
    expect(card).toHaveTextContent("Read only, through the GitHub App");
    expect(card).toHaveTextContent("None in use yet");
    await user.click(within(card).getByRole("button", { name: "Sync now" }));
    expect(await screen.findByText("Loaded version 1.")).toBeVisible();
    const fresh = screen.getByRole("region", { name: "Version 1 is ready to check" });
    expect(fresh).toHaveTextContent("No review can start until one is published.");
    await user.click(within(fresh).getByRole("button", { name: "Check and publish" }));
    const panel = await screen.findByRole("dialog", { name: "Version 1" });
    expect(await within(panel).findByRole("button", { name: /Publish/ })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("gets the way to install the GitHub App when the repo can't be opened", async () => {
    const no = new ApiError(409, "arch-desk can't open example-org/private.", {
      ...{ reason: "no-access", installUrl: INSTALL },
    });
    const { user } = open({}, JORDAN, { connect: () => Promise.reject(no) });
    await user.type(
      await screen.findByRole("textbox", { name: "GitHub repo" }),
      "example-org/private",
    );
    await user.click(screen.getByRole("button", { name: "Connect" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("can't open example-org/private");
    expect(within(alert).getByRole("link", { name: "Install the GitHub App" })).toHaveAttribute(
      "href",
      INSTALL,
    );
  });

  it("says when the server has no GitHub App", async () => {
    open({ installUrl: null });
    expect(await screen.findByText(/can only read a public repo/)).toBeVisible();
  });

  it("changes the repo later, or changes their mind", async () => {
    const { user, rules } = open({
      connection: { ...connection, access: "public", lastSyncedAt: "2026-12-05T01:00:00.000Z" },
      ...{ versions: [aVersion(1)], inUse: 1 },
    });
    expect(await screen.findByText("Read only, as a public repo")).toBeVisible();
    expect(screen.getByText("1, in use now")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Change the repo" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Change the repo" }));
    const branch = screen.getByRole("textbox", { name: "Branch" });
    await user.clear(branch);
    await user.type(branch, "next");
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(rules.connect).toHaveBeenCalledWith("example-org/rules", "next");
    await waitFor(() => {
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });

  it("hears when a sync finds nothing new, or can't run", async () => {
    const sync = vi
      .fn<RulesApi["sync"]>()
      .mockResolvedValueOnce({ isNew: false, version: aVersion(1) })
      .mockRejectedValueOnce(new ApiError(503, "GitHub isn't taking more calls for now."));
    const { user } = open({ connection, versions: [aVersion(1)], inUse: 1 }, JORDAN, { sync });
    await user.click(await screen.findByRole("button", { name: "Sync now" }));
    expect(await screen.findByText(/Nothing is new since version 1/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sync now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("isn't taking more calls");
  });

  it("reads each problem in the rules, with its file", async () => {
    open({
      ...{ connection, inUse: 1 },
      versions: [
        aVersion(2, {
          status: "broken",
          problems: [
            "standards/std-950.md: The id STD-950 is already used by standards/a.md.",
            "There are no rule files in principles/, standards/ or patterns/.",
          ],
        }),
        aVersion(1),
      ],
    });
    const card = await screen.findByRole("region", { name: "Version 2 has 2 problems" });
    expect(card).toHaveTextContent("Reviews keep using version 1 until then.");
    const [first, second] = within(card).getAllByRole("listitem");
    expect(within(first as HTMLElement).getByText("standards/std-950.md")).toBeVisible();
    expect(first).toHaveTextContent("The id STD-950 is already used");
    expect(second).toHaveTextContent(/^There are no rule files/);
    expect(within(card).queryByRole("button")).toBeNull();
  });
});

describe("a rules owner", () => {
  it("waits for an administrator to connect the repo", async () => {
    open({}, MEI);
    expect(await screen.findByRole("region", { name: "No rules repo yet." })).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("checks a new version and publishes it, and can't change the repo", async () => {
    const versions = [aVersion(1, { status: "draft" })];
    const { user, rules } = open({ connection, versions }, MEI);
    const fresh = await screen.findByRole("region", { name: "Version 1 is ready to check" });
    expect(screen.queryByRole("button", { name: "Change the repo" })).toBeNull();
    await user.click(within(fresh).getByRole("button", { name: "Check and publish" }));
    expect(rules.publish).not.toHaveBeenCalled();
    await user.click(await screen.findByRole("button", { name: "Publish version 1" }));
    expect(rules.publish).toHaveBeenCalledWith(1);
    expect(await screen.findByText("1, in use now")).toBeVisible();
    expect(screen.getByRole("region", { name: "Versions" })).toHaveTextContent(
      /Published by Mei Tanaka.*In use/,
    );
  });

  it("hears when the connection won't load", async () => {
    open({}, MEI, { setUp: () => Promise.reject(new ApiError(500, "It's down.")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});
