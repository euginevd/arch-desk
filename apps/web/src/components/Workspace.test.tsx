import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CAN, type Role, ROLES } from "../../../api/src/roles";
import { MENU } from "../menu";
import { fakeDecisions } from "../test-utils/decisions";
import { at, go, openApp, someone } from "../test-utils/open";
import { fakePasskeys } from "../test-utils/passkeys";

const menu = () =>
  within(screen.getByRole("navigation", { name: "Main" }))
    .getAllByRole("link")
    .map((link) => link.textContent);
const sections = () =>
  within(screen.getByRole("navigation", { name: "Settings" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

// docs/experience.md 2 and 2.5.
const SEES: Record<Role, { menu: string[]; settings: string[] }> = {
  project_team: { menu: ["Home", "Designs", "Standards", "Go-live testing"], settings: [] },
  named_architect: {
    menu: ["Home", "Designs", "Decisions", "Standards", "Agents", "Go-live testing"],
    settings: [],
  },
  rules_owner: { menu: ["Home", "Standards"], settings: ["Rules connection"] },
  risk_audit: { menu: ["Home", "Decisions"], settings: ["Audit log"] },
  administrator: {
    menu: ["Home", "Agents"],
    settings: [
      "Workspace",
      "Teams and agents",
      "People and roles",
      "AI model",
      "Rules connection",
      "Audit log",
    ],
  },
};
const settings = { audit: () => Promise.resolve({ entries: [], next: null }) };
/** Still loading: these tests look only at what's around each page. */
const loading = () => new Promise<never>(() => undefined);
const rules = { standards: loading, setUp: loading };
const agents = { teams: loading };

describe("who sees what", () => {
  it.each(ROLES)("gives %s only its own menu and settings", async (role) => {
    at("home");
    openApp(someone(role), { settings, rules });
    expect(menu()).toEqual(SEES[role].menu);
    const gear = screen.queryByRole("link", { name: "Settings" });
    if (!SEES[role].settings.length) {
      expect(gear).toBeNull();
      go("settings");
      expect(screen.getByRole("heading", { name: "There's no page here" })).toHaveFocus();
      return;
    }
    expect(gear).toHaveAttribute("href", "#/settings");
    go("settings");
    expect(sections()).toEqual(SEES[role].settings);
    expect(
      await screen.findByRole("heading", { level: 2, name: sections()[0] ?? "" }),
    ).toHaveFocus();
  });

  it("adds up the roles of someone with more than one", () => {
    at("home");
    const both = someone("rules_owner");
    openApp({ ...both, can: [...both.can, ...someone("risk_audit").can] }, { settings });
    expect(menu()).toEqual(["Home", "Decisions", "Standards"]);
  });

  it("hides Go-live testing while Assurance Team is off", () => {
    at("testing");
    openApp(someone("named_architect", { features: [] }));
    expect(menu()).not.toContain("Go-live testing");
    expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
  });

  it("opens no page by its address that the menu doesn't show", () => {
    for (const role of ROLES) {
      const me = someone(role);
      for (const page of MENU.filter((each) => !SEES[role].menu.includes(each.label))) {
        expect(page.shows(me), `${role} and ${page.id}`).toBe(false);
      }
    }
  });

  it("only asks about actions the server knows", async () => {
    const { sectionsFor } = await import("../pages/settings/sections");
    const everything = someone("administrator", { can: Object.keys(CAN) });
    expect(sectionsFor(everything)).toHaveLength(6);
    expect(MENU.every((page) => page.shows(everything))).toBe(true);
  });
});

it("says on every page that it's a demo, and only in a demo", () => {
  const banner = /Every person, design and decision in it is made up/;
  at("home");
  const { unmount } = openApp(someone("project_team", { demo: true }));
  expect(screen.getByText(banner)).toBeVisible();
  go("designs");
  expect(screen.getByText(banner)).toBeVisible();
  unmount();
  openApp(someone("project_team"));
  expect(screen.queryByText(banner)).toBeNull();
});

describe("the lines under the titles", () => {
  it.each([
    ["home", "What needs you today, and what the agents just finished."],
    ["designs", "Every design being worked on, from intake to signature."],
    ["decisions", "What was decided, who signed it and why."],
    ["standards", "The principles, standards and patterns every design is checked against."],
    ["agents", "Each agent's version and accuracy score, tested on known problems."],
  ])("says what %s is for", (page, line) => {
    at(page);
    openApp(someone("named_architect"), { rules, agents, decisions: fakeDecisions() });
    expect(screen.getByText(line)).toHaveClass("page-line");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("tells an administrator how arch-desk is running for the company", () => {
    at("home");
    openApp(someone("administrator", { workspace: "Harbour Health" }));
    expect(screen.getByText("How arch-desk is running for Harbour Health.")).toBeVisible();
    expect(document.title).toBe("Home · arch-desk");
  });
});

describe("the menu under your name", () => {
  const openMenu = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Health Assist \(sample\)/ }));
    return { user, box: screen.getByRole("region", { name: "You and your workspace" }) };
  };

  it("shows the company's name, its logo and its settings", async () => {
    at("home");
    openApp(someone("administrator", { logo: "/api/work/workspace/logo?v=1" }));
    const { user, box } = await openMenu();
    expect(within(box).getByText("Health Assist (sample)")).toBeVisible();
    expect(box.querySelector("img")).toHaveAttribute("src", "/api/work/workspace/logo?v=1");
    expect(within(box).getByRole("link", { name: "Workspace settings" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(box).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Jordan Lee/ })).toHaveFocus();
  });

  it("closes when something else is clicked, and offers no settings to a project team", async () => {
    at("home");
    openApp(someone("project_team"));
    const { user, box } = await openMenu();
    expect(within(box).queryByRole("link", { name: "Workspace settings" })).toBeNull();
    await user.click(screen.getByRole("heading", { level: 1 }));
    expect(box).not.toBeInTheDocument();
  });

  it("shows the demo as someone else", async () => {
    at("designs");
    const jordan = someone("administrator");
    const { onMe } = openApp(someone("project_team"), {
      session: {
        testAccounts: () =>
          Promise.resolve([
            { key: "project-team", label: "Project team", name: "Tom Walsh" },
            { key: "administrator", label: "Administrator", name: "Jordan Lee" },
          ]),
        testSignIn: () => Promise.resolve(jordan),
      },
    });
    const { user, box } = await openMenu();
    expect(await within(box).findByRole("button", { name: /Tom Walsh.*, now/ })).toBeVisible();
    await user.click(within(box).getByRole("button", { name: /Jordan Lee/ }));
    await waitFor(() => {
      expect(onMe).toHaveBeenCalledWith(jordan);
    });
    expect(window.location.hash).toBe("#/home");
  });

  it("signs out, even when the server can't be reached", async () => {
    at("home");
    const signOut = vi.fn(() => Promise.resolve());
    const { onSignedOut } = openApp(someone("project_team"), { session: { signOut } });
    const { user, box } = await openMenu();
    await user.click(within(box).getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    expect(onSignedOut).toHaveBeenCalled();
  });

  it("opens your passkeys, adds one, and never removes the last", async () => {
    const user = userEvent.setup();
    const passkeys = fakePasskeys();
    at("passkeys");
    openApp(someone("risk_audit"), { session: passkeys });
    const table = await screen.findByRole("table");
    expect(within(table).getByText("Mac, added 2026-12-05")).toBeInTheDocument();
    expect(within(table).getByText("Synced")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Passkey added");
    expect(passkeys.addPasskey).toHaveBeenCalledWith("t".repeat(43));
    await user.click(screen.getByRole("button", { name: "Remove Mac, added 2026-12-05" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Passkey removed");
    expect(screen.queryByText("Mac, added 2026-12-05")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument();
  });
});
