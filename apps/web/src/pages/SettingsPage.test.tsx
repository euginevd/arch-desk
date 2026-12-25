import { SIGN_IN } from "../local";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type People, type SettingsApi, type Team } from "../api";
import { at, openApp, someone } from "../test-utils/open";
import { tidyLogo } from "../tidy-logo";

// A test has no canvas to draw on.
vi.mock("../tidy-logo", () => ({ tidyLogo: vi.fn() }));

const JORDAN = someone("administrator");
const LINK = { token: "t".repeat(43), expiresAt: "2026-12-24T01:00:00.000Z" };
let people: People;
let teams: Team[];

const copyPrompt = () => Promise.resolve({ copyPrompt: true });
const open = (path: string, settings: Partial<SettingsApi>, me = JORDAN) => {
  at(`settings/${path}`);
  return { user: userEvent.setup(), ...openApp(me, { settings: { copyPrompt, ...settings } }) };
};

beforeEach(() => {
  people = {
    people: [
      {
        id: "p-jordan",
        name: "Jordan Lee",
        email: JORDAN.email,
        roles: ["administrator"],
        teams: [],
        joined: true,
        ...{ lastActive: null, away: false },
        workLogin: false,
      },
      {
        id: "p-tom",
        name: "Sam Rivera",
        email: "sam@financialgroup.example",
        roles: ["project_team"],
        teams: ["claims"],
        joined: false,
        ...{ lastActive: null, away: false },
        workLogin: false,
      },
    ],
    teams: [{ id: "claims", name: "Claims" }],
    roles: [
      { id: "project_team", name: "Requester", does: "Submits designs" },
      { id: "chief_architect", name: "Architect", does: "Owns the rules" },
      { id: "administrator", name: "Admin", does: "Manages people" },
      { id: "operator", name: "Operator", does: "Runs the AI" },
    ],
  };
  teams = [
    {
      id: "architecture-team",
      name: "Architecture Team",
      does: "Reviews every design.",
      note: null,
      agents: [{ name: "Chief reviewer", does: "Joins the answers.", planned: false }],
      on: true,
      built: { got: 1, of: 1 },
      evaluated: { got: 1, of: 1 },
      active: 0,
    },
    {
      id: "assurance-team",
      name: "Assurance Team",
      does: "Tests what was built.",
      note: "Built later.",
      agents: [
        { name: "Test analyst", does: "Runs the tests.", planned: false },
        { name: "Risk analyst", does: "Checks suppliers.", planned: true },
      ],
      on: true,
      built: { got: 1, of: 2 },
      evaluated: { got: 0, of: 1 },
      active: 0,
    },
  ];
});

describe("Workspace", () => {
  it("saves a new name, then reads the person again so it shows at the top right", async () => {
    const rename = vi.fn(() => Promise.resolve());
    const { user, onMe } = open("workspace", { rename });
    const box = screen.getByRole("textbox", { name: "Company name" });
    await user.clear(box);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(box, " Harbour Health ");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(rename).toHaveBeenCalledWith("Harbour Health");
    expect(await screen.findByText("Name saved.")).toBeVisible();
    expect(onMe).toHaveBeenCalled();
  });

  it("tidies a picture before it's sent, and says when it can't", async () => {
    const setLogo = vi.fn(() => Promise.resolve());
    const { user } = open("workspace", { setLogo });
    const picker = screen.getByLabelText("Company logo");
    vi.mocked(tidyLogo).mockRejectedValueOnce(new ApiError(0, "We couldn't open that."));
    await user.upload(picker, new File(["x"], "a.png", { type: "image/png" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("couldn't open that");
    expect(setLogo).not.toHaveBeenCalled();
    const tidied = new Blob(["y"], { type: "image/png" });
    vi.mocked(tidyLogo).mockResolvedValueOnce(tidied);
    await user.upload(picker, new File(["x"], "a.svg", { type: "image/svg+xml" }));
    expect(setLogo).toHaveBeenCalledWith(tidied);
    expect(await screen.findByText("Logo saved.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes the logo, and shows why when the server says no", async () => {
    const removeLogo = vi.fn(() => Promise.reject(new ApiError(500, "It didn't work.")));
    const { user } = open("workspace", { removeLogo }, { ...JORDAN, logo: "/logo" });
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("It didn't work.");
  });

  it("has the switch for copying the prompt", async () => {
    const letCopyPrompt = vi.fn((on: boolean) => Promise.resolve({ copyPrompt: on }));
    const { user } = open("workspace", { letCopyPrompt });
    const flip = await screen.findByRole("switch", { name: /copy the solution design prompt/ });
    expect(flip).toBeChecked();
    await user.click(flip);
    expect(letCopyPrompt).toHaveBeenCalledWith(false);
    await waitFor(() => {
      expect(flip).not.toBeChecked();
    });
  });
});

describe("Teams and agents", () => {
  it("shows each team's agents, and a switch for each", async () => {
    const switchTeam = vi.fn((id: string, on: boolean) =>
      Promise.resolve(teams.map((team) => (team.id === id ? { ...team, on } : team))),
    );
    const { user, onMe } = open("teams", { teams: () => Promise.resolve(teams), switchTeam });
    const core = await screen.findByRole("region", { name: "Architecture Team" });
    expect(within(core).getByText("Joins the answers.")).toBeVisible();
    expect(within(core).getByRole("switch")).toBeChecked();
    const flip = screen.getByRole("switch", { name: "Assurance Team" });
    expect(flip).toBeChecked();
    await user.click(flip);
    // Nothing changes until it's confirmed.
    expect(switchTeam).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog", { name: "Disable Assurance Team?" }));
    expect(dialog.getByText(/The server refuses it/)).toBeVisible();
    expect(dialog.getByText(/audit log with your name/)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Disable it" }));
    expect(switchTeam).toHaveBeenCalledWith("assurance-team", false);
    await waitFor(() => {
      expect(flip).not.toBeChecked();
    });
    expect(onMe).toHaveBeenCalled();
  });

  it("keeps being switched on apart from being ready", async () => {
    open("teams", { teams: () => Promise.resolve(teams) });
    const assurance = await screen.findByRole("region", { name: "Assurance Team" });
    expect(within(assurance).getByText("Enabled")).toBeVisible();
    const ready = within(assurance).getByRole("region", { name: /How ready/ });
    expect(ready).toHaveTextContent("Partially implementedNot evaluated");
    expect(ready).toHaveTextContent("1 of 2 agents are built, and none has been evaluated.");
    expect(within(assurance).getByText("Planned")).toBeVisible();
  });

  it("says why a team can't be switched off", async () => {
    const { user } = open("teams", {
      teams: () => Promise.resolve(teams),
      switchTeam: () => Promise.reject(new ApiError(409, "A go-live review is running.")),
    });
    await user.click(await screen.findByRole("switch", { name: "Assurance Team" }));
    await user.click(screen.getByRole("button", { name: "Disable it" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A go-live review is running.");
    expect(screen.getByRole("switch", { name: "Assurance Team" })).toBeChecked();
  });
});

describe("People and roles", () => {
  const list = () => Promise.resolve(structuredClone(people));

  it("lists each person with their roles and teams, and what each role can do", async () => {
    open("people", { people: list });
    const sam = (await screen.findByText("Sam Rivera")).closest("li") as HTMLElement;
    expect(sam).toHaveTextContent("sam@financialgroup.example, Claims team, no passkey yet");
    expect(within(sam).getByText("Requester")).toHaveClass("badge");
    const roles = screen.getByRole("region", { name: "What each role can do" });
    expect(within(roles).getByText("Submits designs")).toBeVisible();
    // Three for now. The server still has the rest.
    expect(within(roles).queryByText("Rules owner")).toBeNull();
  });

  it("adds someone to a new team, then shows their one-time link once", async () => {
    const addProjectTeam = vi.fn((name: string) => Promise.resolve({ id: "cards", name }));
    const addPerson = vi.fn((person: Parameters<SettingsApi["addPerson"]>[0]) =>
      Promise.resolve({
        ...LINK,
        person: {
          ...{ id: "p-new", joined: false, workLogin: false, lastActive: null, away: false },
          ...person,
        },
      }),
    );
    const { user } = open("people", { people: list, addPerson, addProjectTeam });
    await user.click(await screen.findByRole("button", { name: "Add a person" }));
    const dialog = screen.getByRole("dialog", { name: "Add a person" });
    expect(within(dialog).getByRole("textbox", { name: "Name" })).toHaveFocus();
    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Noor Haddad");
    await user.type(within(dialog).getByRole("textbox", { name: "Work email" }), "noor@x.example");
    await user.type(within(dialog).getByRole("textbox", { name: "New project team" }), "Cards");
    await user.click(within(dialog).getByRole("button", { name: "Add team" }));
    expect(await within(dialog).findByRole("checkbox", { name: "Cards" })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Add and get their link" }));
    expect(addPerson).toHaveBeenCalledWith({
      name: "Noor Haddad",
      email: "noor@x.example",
      roles: ["project_team"],
      teams: ["cards"],
    });
    const made = await screen.findByRole("dialog", { name: "A sign-in link for Noor Haddad" });
    expect(within(made).getByRole("textbox", { name: "Link" })).toHaveValue(
      `http://localhost:3000${SIGN_IN}#/enrol/${LINK.token}`,
    );
    await user.click(within(made).getByRole("button", { name: "Copy the link" }));
    expect(await within(made).findByText("Copied.")).toBeVisible();
    await user.click(within(made).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("Noor Haddad is added.");
  });

  it("changes roles, and reads you again when they're yours", async () => {
    const changePerson = vi.fn((_id: string, access: { roles: string[]; teams: string[] }) =>
      Promise.resolve({ ...(people.people[0] as People["people"][number]), ...access }),
    );
    const { user, onMe } = open("people", { people: list, changePerson });
    await user.click(await screen.findByRole("button", { name: "Change Jordan Lee" }));
    const dialog = screen.getByRole("dialog", { name: "Change Jordan Lee" });
    await user.click(within(dialog).getByRole("checkbox", { name: /^Admin/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Pick at least one role.");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Admin/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Requester/ }));
    // It's the only team, so it's picked for them.
    expect(within(dialog).getByRole("checkbox", { name: "Claims" })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(changePerson).toHaveBeenCalledWith("p-jordan", {
      roles: ["administrator", "project_team"],
      teams: ["claims"],
    });
    await waitFor(() => {
      expect(onMe).toHaveBeenCalled();
    });
  });

  it("asks before removing someone, and shows why when it can't", async () => {
    const removePerson = vi.fn(() =>
      Promise.reject(new ApiError(409, "Someone has to be an admin.")),
    );
    const { user } = open("people", { people: list, removePerson });
    await user.click(await screen.findByRole("button", { name: "Change Jordan Lee" }));
    await user.click(screen.getByRole("button", { name: "Remove from arch-desk" }));
    expect(removePerson).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Remove Jordan Lee?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove Jordan Lee" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("has to be an admin");
    await user.click(within(dialog).getByRole("button", { name: "Keep them" }));
    expect(screen.getByRole("dialog", { name: "Change Jordan Lee" })).toBeVisible();
  });

  it("makes a new sign-in link", async () => {
    const newLink = vi.fn(() => Promise.resolve(LINK));
    const { user } = open("people", { people: list, newLink });
    await user.click(await screen.findByRole("button", { name: "Change Sam Rivera" }));
    await user.click(screen.getByRole("button", { name: "Make a new sign-in link" }));
    expect(newLink).toHaveBeenCalledWith("p-tom");
    expect(
      await screen.findByRole("dialog", { name: "A sign-in link for Sam Rivera" }),
    ).toBeVisible();
  });
});

describe("a section that isn't there", () => {
  it("says so", () => {
    open("nothing-here", {});
    expect(screen.getByText(/no page here/)).toBeVisible();
  });
});
