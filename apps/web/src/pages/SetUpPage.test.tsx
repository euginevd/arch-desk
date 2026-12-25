import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Api, Me, RulesSetUp, Version } from "../api";
import { returnFromGitHub } from "../github-return";
import { at, openApp, someone } from "../test-utils/open";
import { aRule, aVersion } from "../test-utils/rules-and-models";
import { SetUpPage } from "./SetUpPage";

const NEW = someone("administrator", { setUp: false, named: false });
const NAMED = { ...NEW, named: true };
const connection = (repo: string) => ({
  ...{ repo, branch: "main", access: "app" as const, connectedBy: "Jordan Lee" },
  ...{ connectedAt: "2026-12-24T00:00:00Z", lastSyncedAt: null, lastTriedAt: null },
  lastProblem: null,
});
const nothing: RulesSetUp = { connection: null, versions: [], inUse: null };
/** GitHub says this is the one repo they picked there. */
const gitHub = () =>
  Promise.resolve({
    step: "choose" as const,
    repos: [{ name: "acme/rules", branch: "main" }],
    url: "https://github.com/apps/an-app/installations/new",
  });
const read = (repo: string, over: Partial<Version> = {}): RulesSetUp => ({
  ...nothing,
  connection: connection(repo),
  versions: [aVersion(1, { repo, status: "draft", ruleCount: 3, ...over })],
});
const step = async () =>
  within(await screen.findByRole("listitem", { current: "step" })).getAllByRole("heading")[0]
    ?.textContent;

describe("a new install", () => {
  it("shows only setup, whatever the address", async () => {
    at("agents");
    openApp(NEW, { rules: { setUp: () => Promise.resolve(nothing) } });
    expect(await step()).toBe("Your company");
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    // It's theirs once they've said who they are.
    expect(screen.getByRole("link", { name: "arch-desk home" })).toBeVisible();
    // Both ways out go to where they came in, and not back to setup.
    for (const name of ["arch-desk home", "Finish later"]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", "/");
    }
    expect(document.title).toBe("Set up · Admin portal");
  });

  it("goes from the company, to their repo, to turning it on", async () => {
    const setUp = vi.fn(() => Promise.resolve(nothing));
    const rename = vi.fn(() => Promise.resolve());
    const connect = vi.fn((repo: string) => {
      setUp.mockResolvedValue(read(repo));
      return Promise.resolve(connection(repo));
    });
    const publish = vi.fn(() => Promise.resolve());
    const added = [
      aRule("STD-1", { name: "Doors are locked" }),
      aRule("STD-2"),
      aRule("PAT-1", { type: "pattern" }),
    ];
    const rules = {
      ...{ setUp, connect, publish, gitHub },
      sync: () => Promise.resolve({ isNew: true, version: aVersion(1) }),
      changes: () => Promise.resolve({ from: null, to: 1, added, changed: [], removed: [] }),
    };
    const api = { rules, settings: { rename } } as unknown as Api;
    const refreshed = vi.fn();
    function Page() {
      const [me, setMe] = useState<Me>(NEW);
      return (
        <SetUpPage
          api={api}
          me={me}
          refresh={() => {
            refreshed();
            setMe(NAMED);
            return Promise.resolve();
          }}
        />
      );
    }
    render(<Page />);
    const user = userEvent.setup();
    const box = await screen.findByLabelText("Company name");
    await user.clear(box);
    await user.type(box, "Harbour Health");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(rename).toHaveBeenCalledWith("Harbour Health");
    expect(await step()).toBe("Your standards");
    const sources = within(screen.getByRole("list", { name: "Where your standards are kept" }));
    expect(sources.getAllByRole("button").map((each) => each.textContent)).toEqual([
      "ConfluenceComing soon",
      "SharePointComing soon",
      "GitHubSynced from your repo",
      "File uploadFiles, folders, zips",
    ]);
    expect(sources.getByRole("button", { name: /Confluence/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /^GitHub/ }));
    await user.type(screen.getByLabelText("Your GitHub organisation"), "acme");
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(connect).toHaveBeenCalledWith("acme/rules", "main");
    expect(await screen.findByText("2 standards")).toBeVisible();
    expect(await step()).toBe("Check them");
    expect(screen.getByText("1 pattern")).toBeVisible();
    expect(screen.getByText(/acme\/rules/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Turn them on" }));
    expect(publish).toHaveBeenCalledWith(1);
    expect(refreshed).toHaveBeenCalledTimes(2);
  });

  it("asks for a GitHub repo, and shows what to fix when its files have problems", async () => {
    const broken = read("acme/rules", { status: "broken", problems: ["std-1.md has no owner"] });
    const setUp = vi.fn(() => Promise.resolve(nothing));
    const connect = vi.fn(() => {
      setUp.mockResolvedValue(broken);
      return Promise.resolve(connection("acme/rules"));
    });
    const sync = vi.fn(() => Promise.resolve({ isNew: true, version: aVersion(1) }));
    at("overview");
    openApp(NAMED, { rules: { setUp, gitHub, connect, sync } });
    const user = userEvent.setup();
    expect(await screen.findByRole("link", { name: "Financial Group home" })).toBeVisible();
    await user.click(await screen.findByRole("button", { name: /^GitHub/ }));
    await user.type(screen.getByLabelText("Your GitHub organisation"), "acme");
    await user.click(screen.getByRole("button", { name: "Connect GitHub" }));
    expect(await screen.findByText("std-1.md has no owner")).toBeVisible();
    expect(screen.getByText("1 thing needs fixing first.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Turn them on" })).toBeNull();
    // They can still go back and pick somewhere else.
    await user.click(screen.getByRole("button", { name: "Change where your standards are" }));
    expect(await step()).toBe("Your standards");
  });

  it("carries on when they come back from GitHub with other standards loaded", async () => {
    window.history.replaceState(null, "", "/?github=installed");
    returnFromGitHub();
    const connect = vi.fn(() => Promise.resolve(connection("acme/rules")));
    const sync = vi.fn(() => Promise.resolve({ isNew: true, version: aVersion(2) }));
    const setUp = () => Promise.resolve(read("acme/old"));
    const changes = () =>
      Promise.resolve({ from: null, to: 1, added: [], changed: [], removed: [] });
    openApp(NAMED, { rules: { setUp, gitHub, connect, sync, changes } });
    await waitFor(() => {
      expect(connect).toHaveBeenCalledWith("acme/rules", "main");
    });
  });
});
