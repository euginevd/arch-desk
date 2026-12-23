import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type People, type SettingsApi, type Team } from "../api";
import { at, openApp, someone } from "../test-utils/open";

const JORDAN = someone("administrator");
const LINK = { token: "t".repeat(43), expiresAt: "2026-12-24T01:00:00.000Z" };
let people: People;
let teams: Team[];

const open = (path: string, settings: Partial<SettingsApi>, me = JORDAN) => {
  at(`settings/${path}`);
  return { user: userEvent.setup(), ...openApp(me, { settings }) };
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
        workLogin: false,
      },
      {
        id: "p-tom",
        name: "Tom Walsh",
        email: "tom@health-assist.example",
        roles: ["project_team"],
        teams: ["claims"],
        joined: false,
        workLogin: false,
      },
    ],
    teams: [{ id: "claims", name: "Claims" }],
    roles: [
      { id: "project_team", name: "Project team", does: "Submits designs" },
      { id: "administrator", name: "Administrator", does: "Manages people" },
    ],
  };
  teams = [
    {
      id: "architecture-team",
      name: "Architecture Team",
      does: "Reviews every design.",
      note: null,
      agents: [{ name: "Chief architect", does: "Joins the answers." }],
      always: true,
      on: true,
    },
    {
      id: "assurance-team",
      name: "Assurance Team",
      does: "Tests what was built.",
      note: "Built later.",
      agents: [{ name: "Test analyst", does: "Runs the tests." }],
      always: false,
      on: true,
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

  it("sends a small picture, and stops a big one before it's sent", async () => {
    const setLogo = vi.fn(() => Promise.resolve());
    const { user } = open("workspace", { setLogo });
    const picker = screen.getByLabelText("Company logo");
    await user.upload(
      picker,
      new File([new Uint8Array(300 * 1024)], "a.png", { type: "image/png" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("256 KB at most");
    expect(setLogo).not.toHaveBeenCalled();
    const small = new File(["x"], "a.png", { type: "image/png" });
    await user.upload(picker, small);
    expect(setLogo).toHaveBeenCalledWith(small);
    expect(await screen.findByText("Logo saved.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes the logo, and shows why when the server says no", async () => {
    const removeLogo = vi.fn(() => Promise.reject(new ApiError(500, "It didn't work.")));
    const { user } = open("workspace", { removeLogo }, { ...JORDAN, logo: "/logo" });
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("It didn't work.");
  });
});

describe("Teams and agents", () => {
  it("shows each team's agents, and a switch for the add-ons only", async () => {
    const switchTeam = vi.fn((id: string, on: boolean) =>
      Promise.resolve(teams.map((team) => (team.id === id ? { ...team, on } : team))),
    );
    const { user, onMe } = open("teams", { teams: () => Promise.resolve(teams), switchTeam });
    const core = await screen.findByRole("region", { name: "Architecture Team" });
    expect(within(core).getByText("Always on")).toBeVisible();
    expect(within(core).getByText("Joins the answers.")).toBeVisible();
    expect(within(core).queryByRole("switch")).toBeNull();
    const flip = screen.getByRole("switch", { name: "Assurance Team" });
    expect(flip).toBeChecked();
    await user.click(flip);
    expect(switchTeam).toHaveBeenCalledWith("assurance-team", false);
    await waitFor(() => {
      expect(flip).not.toBeChecked();
    });
    expect(onMe).toHaveBeenCalled();
  });

  it("says why a team can't be switched off", async () => {
    const { user } = open("teams", {
      teams: () => Promise.resolve(teams),
      switchTeam: () => Promise.reject(new ApiError(409, "A go-live review is running.")),
    });
    await user.click(await screen.findByRole("switch", { name: "Assurance Team" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A go-live review is running.");
    expect(screen.getByRole("switch", { name: "Assurance Team" })).toBeChecked();
  });
});

describe("People and roles", () => {
  const list = () => Promise.resolve(structuredClone(people));

  it("lists each person with their roles and teams, and what each role can do", async () => {
    open("people", { people: list });
    const tom = (await screen.findByText("Tom Walsh")).closest("li") as HTMLElement;
    expect(tom).toHaveTextContent("tom@health-assist.example, Claims team, no passkey yet");
    expect(within(tom).getByText("Project team")).toHaveClass("badge");
    const roles = screen.getByRole("region", { name: "What each role can do" });
    expect(within(roles).getByText("Submits designs")).toBeVisible();
  });

  it("adds someone to a new team, then shows their one-time link once", async () => {
    const addProjectTeam = vi.fn((name: string) => Promise.resolve({ id: "cards", name }));
    const addPerson = vi.fn((person: Parameters<SettingsApi["addPerson"]>[0]) =>
      Promise.resolve({
        ...LINK,
        person: { id: "p-new", joined: false, workLogin: false, ...person },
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
      `http://localhost:3000/#/enrol/${LINK.token}`,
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
    await user.click(within(dialog).getByRole("checkbox", { name: /Administrator/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Pick at least one role.");
    await user.click(within(dialog).getByRole("checkbox", { name: /Administrator/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Project team/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Claims" }));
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
      Promise.reject(new ApiError(409, "Someone has to be an administrator.")),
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
    await user.click(await screen.findByRole("button", { name: "Change Tom Walsh" }));
    await user.click(screen.getByRole("button", { name: "Make a new sign-in link" }));
    expect(newLink).toHaveBeenCalledWith("p-tom");
    expect(
      await screen.findByRole("dialog", { name: "A sign-in link for Tom Walsh" }),
    ).toBeVisible();
  });
});

describe("Audit log", () => {
  const entry = (id: number, what: string, by: string | null) => ({
    id,
    at: "2026-12-05T01:00:00.000Z",
    by,
    action: "x.y",
    what,
  });

  it("shows what, who and when, and older entries on request", async () => {
    const audit = vi.fn((before: number | null = null) =>
      Promise.resolve(
        before === null
          ? { entries: [entry(9, "Turned Assurance Team on", "Jordan Lee")], next: 9 }
          : { entries: [entry(8, "Loaded rules version 2.4", null)], next: null },
      ),
    );
    const { user } = open("audit", { audit }, someone("risk_audit"));
    const row = (await screen.findByText("Turned Assurance Team on")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("Jordan Lee");
    expect(within(row).queryByRole("button")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect((await screen.findByText("Loaded rules version 2.4")).closest("li")).toHaveTextContent(
      "arch-desk",
    );
    expect(audit).toHaveBeenLastCalledWith(9);
    expect(screen.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("says when it won't load, or has nothing in it", async () => {
    const { unmount } = open("audit", { audit: () => Promise.reject(new Error("x")) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
    unmount();
    open("audit", { audit: () => Promise.resolve({ entries: [], next: null }) });
    expect(await screen.findByText("Nothing has changed yet.")).toBeVisible();
  });
});

describe("a section that isn't yours", () => {
  it("says so", () => {
    open("people", {}, someone("rules_owner"));
    expect(screen.getByText(/no section here, or your role can't open it/)).toBeVisible();
  });
});
