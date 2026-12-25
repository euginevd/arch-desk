import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CAN, type Role, ROLES } from "../../../api/src/roles";
import { adminPlace, sectionsIn } from "../admin";
import { MENU } from "../menu";
import { PORTAL_IDS, PORTALS } from "../portals";
import { fakeDecisions } from "../test-utils/decisions";
import { address, at, go, openApp, holding, someone } from "../test-utils/open";
import { fakePasskeys } from "../test-utils/passkeys";

const loading = () => new Promise<never>(() => undefined);
const menu = () =>
  within(screen.getByRole("navigation", { name: "Main" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

// docs/experience.md 2 and 2.5. What each role's portal and menu are, in full, and every page it can
// open.
interface Sees {
  portal: string;
  menu: string[];
  first: string;
  opens: string[];
}
const SEES: Record<Role, Sees> = {
  project_team: {
    portal: "Requester portal",
    menu: ["Home", "Designs"],
    first: "requester",
    opens: ["requester", "requests"],
  },
  reviewer: {
    portal: "Reviewer portal",
    menu: ["Home", "Reviews", "Decisions"],
    first: "home",
    opens: ["home", "designs", "decisions"],
  },
  named_architect: {
    portal: "Reviewer portal",
    menu: ["Home", "Reviews", "Decisions", "Go-live"],
    first: "home",
    opens: ["home", "designs", "go-live", "decisions"],
  },
  // All a reviewer has, and Governance.
  lead_reviewer: {
    portal: "Reviewer portal",
    menu: ["Home", "Reviews", "Decisions", "Go-live", "Governance"],
    first: "home",
    opens: ["home", "designs", "go-live", "decisions", "governance", "standards", "audit"],
  },
  administrator: {
    portal: "Admin portal",
    menu: ["Overview", "Platform", "AI operations"],
    first: "overview",
    opens: ["overview", "connections", "agents", "security"],
  },
  // The old roles. Each still opens what it did.
  rules_owner: {
    portal: "Reviewer portal",
    menu: ["Governance"],
    first: "standards",
    opens: ["standards", "connections"],
  },
  risk_audit: {
    portal: "Reviewer portal",
    menu: ["Decisions", "Governance"],
    first: "governance",
    opens: ["governance", "audit", "decisions"],
  },
  chief_architect: {
    portal: "Reviewer portal",
    menu: ["Decisions", "Governance"],
    first: "governance",
    opens: ["governance", "standards", "audit", "decisions"],
  },
  operator: {
    portal: "Admin portal",
    menu: ["Overview", "AI operations"],
    first: "overview",
    opens: ["overview", "agents", "security"],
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
  it.each(ROLES)("gives %s only its own portal and menu", (role) => {
    const sees = SEES[role];
    at(sees.first);
    openApp(someone(role));
    // The bar across the top. A page's own title is a header too, but not this one.
    expect(screen.getAllByRole("banner")[0]).toHaveTextContent(sees.portal);
    // One portal, so there's nothing to change to.
    // An old rules owner has two: the rules, and the connection they come from.
    if (role !== "rules_owner") {
      expect(screen.queryByRole("button", { name: sees.portal })).toBeNull();
    }
    expect(menu()).toEqual(sees.menu);
    expect(screen.getByRole("link", { name: "Financial Group home" })).toHaveAttribute(
      "href",
      `#/${sees.first}`,
    );
    if (["administrator", "operator"].includes(role)) return;
    go("settings");
    expect(screen.getByRole("heading", { name: "There's no page here" })).toHaveFocus();
  });

  it("lists every page of each section, and marks the one that's open", () => {
    at("overview");
    openApp(holding("administrator", "lead_reviewer"), {
      settings: { features: loading },
    });
    const pages = (section: string) => {
      const main = screen.getByRole("navigation", { name: "Main" });
      go(within(main).getByRole("link", { name: section }).getAttribute("href")?.slice(2) ?? "");
      const links = within(
        screen.getByRole("navigation", { name: `${section} pages` }),
      ).getAllByRole("link");
      expect(links[0]).toHaveAttribute("aria-current", "page");
      return links.map((link) => link.textContent);
    };
    expect(pages("Platform")).toEqual([
      ...["Features", "People and roles", "Connections", "Workspace"],
    ]);
    expect(pages("AI operations")).toEqual([
      ...["Agents", "AI model", "Evaluations", "Model choice", "Security", "Cost"],
    ]);
    go("home");
    expect(pages("Governance")).toEqual([...["Overview", "Rules", "Audit log"]]);
  });

  it("adds up the roles of someone with more than one", () => {
    at("audit");
    const both = holding("rules_owner", "risk_audit");
    openApp(both);
    expect(menu()).toEqual(["Decisions", "Governance"]);
  });

  it("hides Go-live while Assurance Team is off", () => {
    at("go-live");
    openApp(someone("named_architect", { features: [] }));
    expect(menu()).toEqual(["Home"]);
    expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
  });

  it("opens by its address only the pages a role has", () => {
    for (const role of ROLES) {
      const opens = MENU.filter((page) => page.shows(someone(role))).map((page) => page.id);
      expect(opens.sort(), role).toEqual([...SEES[role].opens].sort());
    }
  });

  it("only asks about actions the server knows", async () => {
    const { sectionsFor } = await import("../pages/settings/sections");
    expect(sectionsFor(casey())).toHaveLength(4);
    const features = ["architecture-team", "assurance-team", "portfolio-team"];
    const everyTeam = { ...casey(), features };
    expect(MENU.every((page) => page.shows(everyTeam))).toBe(true);
  });
});

/** Where a portal's own first page is. */
const ADDRESS: Partial<Record<string, string>> = {
  requester: "/requester",
  home: "/reviewer",
  overview: "/admin",
};

describe("the way in", () => {
  // Anyone may open the All portals page's link to another portal, or an old bookmark of Home.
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
      expect(address()).toBe(ADDRESS[SEES[role].first] ?? `/reviewer#/${SEES[role].first}`);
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
      expect(address()).toBe(`${to === "requests" ? "/requester" : "/reviewer"}#/${to}/D-0001`);
    });
    expect(screen.queryByRole("heading", { name: "There's no page here" })).toBeNull();
  });

  it("opens no design for someone who can't read one", () => {
    for (const role of [
      "rules_owner",
      "risk_audit",
      "chief_architect",
      "administrator",
      "operator",
    ] as const) {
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
    ["rules_owner", "settings/rules", "Connections"],
    ["administrator", "settings/rules", "Connections"],
    ["risk_audit", "settings/audit", "Audit log"],
    ["chief_architect", "settings/audit", "Audit log"],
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
    expect(screen.getByRole("button", { name: "Reviewer portal" })).toBeVisible();
    expect(menu()).toEqual(SEES.lead_reviewer.menu);
    go("standards");
    expect(menu()).toEqual(SEES.lead_reviewer.menu);
    go("overview");
    expect(menu()).toEqual(SEES.administrator.menu);
    // Governance is only in the Reviewer portal.
    go("standards");
    expect(menu()).toEqual(SEES.lead_reviewer.menu);
  });

  it("closes that menu with Escape, or a click somewhere else", async () => {
    const user = userEvent.setup();
    at("home");
    openApp(casey());
    const button = screen.getByRole("button", { name: "Reviewer portal" });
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
    // An old rules owner's other page is in the Admin portal.
    MENU.filter(
      (page) => page.shows(someone(role)) && !(role === "rules_owner" && page.id === "connections"),
    ).map((page) => [page.id, role, page.label] as const),
  );
  it.each(PAGES)("%s, for %s, has one title, and says where it is in the tab", (id, role, page) => {
    const me = someone(role);
    const place = adminPlace(
      sectionsIn(
        PORTAL_IDS.find((each) => PORTALS[each].name === SEES[role].portal) ?? "admin",
        me,
      ),
      { page: id, path: [] },
    );
    const label = place?.page.label ?? page;
    const top = place?.section.label ?? label;
    at(id);
    openApp(me, {
      decisions: fakeDecisions(),
      templates: { list: loading },
    });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.title).toBe(`${label} · ${SEES[role].portal}`);
    const link = within(screen.getByRole("navigation", { name: "Main" })).queryByRole("link", {
      name: top,
    });
    if (SEES[role].menu.includes(top)) expect(link).toHaveAttribute("aria-current", "page");
    else expect(link).toBeNull();
  });
});

describe("the menu under your name", () => {
  const openMenu = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Jordan Lee|Alex Reid|Sam Rivera/ }));
    return { user, box: screen.getByRole("region", { name: "You and your workspace" }) };
  };

  it("says who's signed in, their job and their company, with its logo", async () => {
    at("home");
    openApp(
      someone("administrator", {
        job: "Platform admin",
        logo: "/api/work/workspace/logo?v=1",
      }),
    );
    // The company is on the left already, so the name on the right has the job under it.
    const who = screen.getByRole("button", { name: /Jordan Lee/ });
    expect(who).toHaveTextContent("Platform admin");
    expect(who).not.toHaveTextContent("Financial Group");
    // The company's name and the portal's are enough here.
    expect(screen.queryByText("arch-desk", { selector: ".topbar *" })).toBeNull();
    const { user, box } = await openMenu();
    for (const words of ["Jordan Lee", "Platform admin", "Financial Group"]) {
      expect(within(box).getByText(words)).toBeVisible();
    }
    expect(box.querySelector("img")).toHaveAttribute("src", "/api/work/workspace/logo?v=1");
    await user.keyboard("{Escape}");
    expect(box).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Jordan Lee/ })).toHaveFocus();
  });

  it.each(["project_team", "named_architect", "administrator"] as const)(
    "has the same rows for %s, and the arrow keys go through them",
    async (role) => {
      at(role === "project_team" ? "requester" : "home");
      const me = someone(role);
      openApp(me);
      const user = userEvent.setup();
      const button = screen.getByRole("button", { name: new RegExp(me.name) });
      button.focus();
      await user.keyboard("{ArrowDown}");
      const rows = ["Architecture library", "All portals", "Manage passkeys", "Sign out"];
      for (const row of rows) {
        expect(document.activeElement).toHaveTextContent(row);
        await user.keyboard("{ArrowDown}");
      }
      expect(document.activeElement).toHaveTextContent(rows[0] ?? "");
      await user.keyboard("{ArrowUp}");
      expect(document.activeElement).toHaveTextContent("Sign out");
      await user.keyboard("{Escape}");
      expect(button).toHaveFocus();
      expect(screen.queryByRole("region", { name: "You and your workspace" })).toBeNull();
    },
  );

  it("closes when something else is clicked", async () => {
    at("home");
    openApp(someone("project_team"));
    const { user, box } = await openMenu();
    await user.click(screen.getByRole("heading", { level: 1 }));
    expect(box).not.toBeInTheDocument();
  });

  it("shows only the person signed in, and the way to the other portals", async () => {
    at("designs");
    openApp({ ...someone("project_team"), demo: true, version: "1.2.3" });
    const { box } = await openMenu();
    expect(within(box).getAllByRole("button")).toHaveLength(1);
    expect(within(box).getByRole("link", { name: "All portals" })).toHaveAttribute("href", "/");
    expect(box).not.toHaveTextContent("1.2.3");
  });

  it("says which release it is to an administrator only", async () => {
    at("home");
    openApp({ ...someone("administrator"), version: "1.2.3" });
    const { box } = await openMenu();
    expect(box).toHaveTextContent("arch-desk 1.2.3");
  });

  it("signs out, even when the server can't be reached", async () => {
    at("home");
    const signOut = vi.fn(() => Promise.resolve());
    const { onSignedOut } = openApp(someone("project_team"), { session: { signOut } });
    const { user, box } = await openMenu();
    await user.click(within(box).getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    expect(onSignedOut).toHaveBeenCalled();
    // The sign-in page is the one for the portal they were in.
    expect(address()).toBe("/requester");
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
