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

// docs/experience.md 2 and 2.5. What each role's portal, menu and settings are, in full, and the
// pages it can open that its menu leaves out.
interface Sees {
  portal: string;
  menu: string[];
  first: string;
  offMenu: string[];
  settings: string[];
}
const SEES: Record<Role, Sees> = {
  project_team: {
    portal: "Requester portal",
    menu: ["Home", "Designs"],
    first: "requester",
    offMenu: ["messages", "standards"],
    settings: [],
  },
  named_architect: {
    portal: "Architect portal",
    menu: ["Today", "Designs"],
    first: "home",
    offMenu: ["standards", "decisions", "testing"],
    settings: [],
  },
  rules_owner: {
    portal: "Admin portal",
    menu: ["Standards"],
    first: "standards",
    offMenu: [],
    settings: [],
  },
  risk_audit: {
    portal: "Admin portal",
    menu: ["Audit"],
    first: "audit",
    offMenu: ["decisions"],
    settings: [],
  },
  administrator: {
    portal: "Admin portal",
    menu: ["Overview", "Agents", "Standards", "Security", "Audit"],
    first: "overview",
    offMenu: [],
    settings: ["Workspace", "Teams and agents", "People and roles", "AI model"],
  },
};
/** Someone with every role, as the demo's Casey is. */
const casey = () =>
  someone("administrator", {
    name: "Casey Morgan",
    roles: [...ROLES],
    can: Object.keys(CAN),
    teams: [{ id: "claims", name: "Claims" }],
  });

describe("who sees what", () => {
  it.each(ROLES)("gives %s only its own portal, menu and settings", async (role) => {
    const sees = SEES[role];
    at(sees.first);
    openApp(someone(role));
    // The bar across the top. A page's own title is a header too, but not this one.
    expect(screen.getAllByRole("banner")[0]).toHaveTextContent(sees.portal);
    // One portal, so there's nothing to change to.
    expect(screen.queryByRole("button", { name: sees.portal })).toBeNull();
    expect(menu()).toEqual(sees.menu);
    expect(screen.getByRole("link", { name: "arch-desk home" })).toHaveAttribute(
      "href",
      `#/${sees.first}`,
    );
    const gear = screen.queryByRole("link", { name: "Settings" });
    if (!sees.settings.length) {
      expect(gear).toBeNull();
      go("settings");
      expect(screen.getByRole("heading", { name: "There's no page here" })).toHaveFocus();
      return;
    }
    expect(gear).toHaveAttribute("href", "#/settings");
    go("settings");
    expect(sections()).toEqual(sees.settings);
    expect(
      await screen.findByRole("heading", { level: 2, name: sections()[0] ?? "" }),
    ).toHaveFocus();
  });

  it("adds up the roles of someone with more than one", () => {
    at("audit");
    const both = someone("rules_owner", { roles: ["rules_owner", "risk_audit"] });
    openApp({ ...both, can: [...both.can, ...someone("risk_audit").can] });
    expect(menu()).toEqual(["Standards", "Audit"]);
  });

  it("hides Go-live testing while Assurance Team is off", () => {
    at("testing");
    openApp(someone("named_architect", { features: [] }));
    expect(menu()).not.toContain("Go-live testing");
    expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
  });

  it("opens by its address only what the menu shows, and the few pages links reach", () => {
    for (const role of ROLES) {
      const { menu: shown, offMenu } = SEES[role];
      const me = someone(role);
      const opens = MENU.filter((page) => page.shows(me));
      const labels = opens.filter((page) => !offMenu.includes(page.id)).map((page) => page.label);
      expect(labels, role).toEqual(shown);
      expect(
        opens
          .filter((page) => offMenu.includes(page.id))
          .map((page) => page.id)
          .sort(),
      ).toEqual([...offMenu].sort());
    }
  });

  it("only asks about actions the server knows", async () => {
    const { sectionsFor } = await import("../pages/settings/sections");
    expect(sectionsFor(casey())).toHaveLength(4);
    const everyTeam = { ...casey(), features: ["assurance-team", "portfolio-team"] };
    expect(MENU.every((page) => page.shows(everyTeam))).toBe(true);
  });
});

describe("the way in", () => {
  // Anyone may open the project page's link to another portal, or an old bookmark of Home.
  it.each(
    ROLES.flatMap((role) =>
      ["home", "requester", "overview"]
        .filter((page) => page !== SEES[role].first)
        .map((page) => [role, page] as const),
    ),
  )("sends %s from #/%s to their own first page", async (role, page) => {
    at(page);
    openApp(someone(role));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/${SEES[role].first}`);
    });
    expect(screen.queryByRole("heading", { name: "There's no page here" })).toBeNull();
    expect(menu()).toEqual(SEES[role].menu);
  });

  it.each([
    ["project_team", "designs", "requests"],
    ["named_architect", "requests", "designs"],
  ] as const)("opens a design for %s from the other portal's address", async (role, from, to) => {
    at(`${from}/D-0001`);
    openApp(someone(role));
    await waitFor(() => {
      expect(window.location.hash).toBe(`#/${to}/D-0001`);
    });
    expect(screen.queryByRole("heading", { name: "There's no page here" })).toBeNull();
  });

  it("opens no design for someone who can't read one", () => {
    for (const role of ["rules_owner", "risk_audit", "administrator"] as const) {
      at("designs/D-0001");
      const { unmount } = openApp(someone(role));
      expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
      expect(screen.getByRole("link", { name: "Go to your first page" })).toHaveAttribute(
        "href",
        `#/${SEES[role].first}`,
      );
      expect(window.location.hash).toBe("#/designs/D-0001");
      unmount();
    }
  });
});

describe("what used to be in Settings", () => {
  it.each([
    ["rules_owner", "settings/rules", "Standards"],
    ["administrator", "settings/rules", "Standards"],
    ["risk_audit", "settings/audit", "Audit"],
    ["administrator", "settings/audit", "Audit"],
  ] as const)("opens for %s from the old address, %s", (role, old, title) => {
    at(old);
    openApp(someone(role));
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
  });
});

describe("someone with every role", () => {
  it("changes portal from the menu under the name, and a shared page stays in the one that's open", async () => {
    const user = userEvent.setup();
    at("requester");
    openApp(casey());
    expect(menu()).toEqual(SEES.project_team.menu);
    await user.click(screen.getByRole("button", { name: "Requester portal" }));
    const portals = within(screen.getByRole("list", { name: "Portals" })).getAllByRole("link");
    expect(portals.map((link) => link.getAttribute("href"))).toEqual([
      "#/requester",
      "#/home",
      "#/overview",
    ]);
    expect(portals[0]).toHaveAttribute("aria-current", "true");
    go("home");
    expect(screen.getByRole("button", { name: "Architect portal" })).toBeVisible();
    expect(menu()).toEqual(SEES.named_architect.menu);
    go("standards");
    expect(menu()).toEqual(SEES.named_architect.menu);
    go("overview");
    expect(menu()).toEqual(SEES.administrator.menu);
    go("standards");
    expect(menu()).toEqual(SEES.administrator.menu);
  });

  it("closes that menu with Escape, or a click somewhere else", async () => {
    const user = userEvent.setup();
    at("home");
    openApp(casey());
    const button = screen.getByRole("button", { name: "Architect portal" });
    await user.click(button);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("list", { name: "Portals" })).toBeNull();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.click(screen.getByRole("main"));
    expect(screen.queryByRole("list", { name: "Portals" })).toBeNull();
  });
});

describe("each page", () => {
  const PAGES = ROLES.flatMap((role) =>
    MENU.filter((page) => page.id !== "testing" && page.shows(someone(role))).map(
      (page) => [page.id, role, page.label] as const,
    ),
  );
  it.each(PAGES)(
    "%s, for %s, has one title, and says where it is in the tab",
    (id, role, label) => {
      at(id);
      openApp(someone(role), { decisions: fakeDecisions() });
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(document.title).toBe(`${label} · ${SEES[role].portal}`);
      const link = within(screen.getByRole("navigation", { name: "Main" })).queryByRole("link", {
        name: label,
      });
      if (SEES[role].menu.includes(label)) expect(link).toHaveAttribute("aria-current", "page");
      else expect(link).toBeNull();
    },
  );
});

describe("the menu under your name", () => {
  const openMenu = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Sample company/ }));
    return { user, box: screen.getByRole("region", { name: "You and your workspace" }) };
  };

  it("shows the company's name, its logo and its settings", async () => {
    at("home");
    openApp(someone("administrator", { logo: "/api/work/workspace/logo?v=1" }));
    const { user, box } = await openMenu();
    expect(within(box).getByText("Sample company")).toBeVisible();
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
    const { onMe } = openApp(
      { ...someone("project_team"), demo: true, version: "1.2.3" },
      {
        session: {
          testAccounts: () =>
            Promise.resolve([
              { key: "project-team", label: "Solution architect", name: "Sam Rivera" },
              { key: "administrator", label: "Platform administrator", name: "Jordan Lee" },
            ]),
          testSignIn: () => Promise.resolve(jordan),
        },
      },
    );
    const { user, box } = await openMenu();
    expect(await within(box).findByRole("button", { name: /Sam Rivera.*, now/ })).toBeVisible();
    expect(box).toHaveTextContent("arch-desk 1.2.3");
    await user.click(within(box).getByRole("button", { name: /Jordan Lee/ }));
    await waitFor(() => {
      // Where they land is in App.test.tsx.
      expect(onMe).toHaveBeenCalledWith(jordan);
    });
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
