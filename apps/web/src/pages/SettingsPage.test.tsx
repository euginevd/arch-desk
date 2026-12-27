import { SIGN_IN } from "../local";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type People, type SettingsApi } from "../api";
import { at, openApp, someone } from "../test-utils/open";
import { tidyLogo } from "../tidy-logo";

// A test has no canvas to draw on.
vi.mock("../tidy-logo", () => ({ tidyLogo: vi.fn() }));

const JORDAN = someone("administrator");
const LINK = { token: "t".repeat(43), expiresAt: "2026-12-24T01:00:00.000Z" };
let people: People;

const open = (path: string, settings: Partial<SettingsApi>, me = JORDAN) => {
  at(`settings/${path}`);
  return { user: userEvent.setup(), ...openApp(me, { settings }) };
};

beforeEach(() => {
  people = {
    people: [
      {
        id: "p-jordan",
        name: "Jordan",
        email: JORDAN.email,
        roles: ["administrator"],
        specialties: [],
        teams: [],
        joined: true,
        ...{ lastActive: null, away: false },
        workLogin: false,
      },
      {
        id: "p-tom",
        name: "Sam",
        email: "sam@financialgroup.example",
        roles: ["project_team"],
        specialties: [],
        teams: ["claims"],
        joined: false,
        ...{ lastActive: null, away: false },
        workLogin: false,
      },
    ],
    teams: [{ id: "claims", name: "Claims", reviewer: null }],
    roles: [
      { id: "project_team", name: "Solution architect", does: "Submits designs" },
      { id: "lead_reviewer", name: "Lead reviewer", does: "Owns the rules" },
      { id: "administrator", name: "Admin", does: "Manages people" },
    ],
  };
});

describe("Workspace", () => {
  it("saves a new name, then reads the person again so it shows at the top right", async () => {
    const rename = vi.fn(() => Promise.resolve());
    const { user, onMe } = open("workspace", { rename });
    const box = screen.getByRole("textbox", { name: "Company name" });
    const save = () =>
      within(box.closest("form") ?? document.body).getByRole("button", { name: "Save" });
    await user.clear(box);
    expect(save()).toBeDisabled();
    await user.type(box, " Harbour Health ");
    await user.click(save());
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
});

describe("Users and roles", () => {
  const list = () => Promise.resolve(structuredClone(people));

  it("lists each person with their roles and teams, and what each role can do", async () => {
    open("people", { people: list });
    const sam = (await screen.findByText("Sam")).closest("li") as HTMLElement;
    expect(sam).toHaveTextContent("sam@financialgroup.example, Claims team, no passkey yet");
    expect(within(sam).getByText("Solution architect")).toHaveClass("badge");
    const roles = screen.getByRole("region", { name: "What each role can do" });
    expect(within(roles).getByText("Submits designs")).toBeVisible();
    // Three for now. The server still has the rest.
    expect(within(roles).queryByText("Rules owner")).toBeNull();
  });

  it("sets a team's reviewer, from the people who can review", async () => {
    const [jordan] = people.people;
    if (!jordan) throw new Error("nobody");
    people.people.push({ ...jordan, id: "p-grace", name: "Grace", roles: ["lead_reviewer"] });
    const setReviewer = vi.fn((_team: string, reviewer: string | null) => {
      people.teams = people.teams.map((team) => ({ ...team, reviewer }));
      return Promise.resolve();
    });
    const { user } = open("people", { people: list, setReviewer });
    const teams = await screen.findByRole("region", { name: "Project teams" });
    expect(teams).toHaveTextContent("No reviewer yet");
    await user.click(within(teams).getByRole("button", { name: "Change the reviewer for Claims" }));
    const dialog = screen.getByRole("dialog", { name: "Reviewer for Claims" });
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    const names = within(dialog).getAllByRole("option");
    expect(names.map((each) => each.textContent)).toEqual(["Nobody", "Grace"]);
    await user.selectOptions(within(dialog).getByRole("combobox"), "Grace");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(setReviewer).toHaveBeenCalledWith("claims", "p-grace");
    expect(await screen.findByText("Grace reviews for Claims now")).toBeVisible();
    expect(screen.getByRole("region", { name: "Project teams" })).toHaveTextContent(
      "Designs go to Grace",
    );
  });

  it("adds someone to a new team, then shows their one-time link once", async () => {
    const addProjectTeam = vi.fn((name: string) => Promise.resolve({ id: "cards", name }));
    const addPerson = vi.fn((person: Parameters<SettingsApi["addPerson"]>[0]) =>
      Promise.resolve({
        ...LINK,
        person: {
          ...{ id: "p-new", joined: false, workLogin: false, lastActive: null, away: false },
          ...person,
          specialties: person.specialties ?? [],
        },
      }),
    );
    const { user } = open("people", { people: list, addPerson, addProjectTeam });
    await user.click(await screen.findByRole("button", { name: "Add a user" }));
    const dialog = screen.getByRole("dialog", { name: "Add a user" });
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
      specialties: [],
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

  it("changes someone's roles, and needs at least one", async () => {
    const changePerson = vi.fn((_id: string, access: { roles: string[]; teams: string[] }) =>
      Promise.resolve({ ...(people.people[0] as People["people"][number]), ...access }),
    );
    const kim = {
      ...(people.people[0] as People["people"][number]),
      id: "p-kim",
      name: "Kim Tran",
    };
    people.people.push({ ...kim, email: "kim@financialgroup.example" });
    const { user } = open("people", { people: list, changePerson });
    await user.click(await screen.findByRole("button", { name: "Change Kim Tran" }));
    const dialog = screen.getByRole("dialog", { name: "Change Kim Tran" });
    await user.click(within(dialog).getByRole("checkbox", { name: /^Admin/ }));
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Pick at least one role.");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Admin/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /Solution architect/ }));
    // It's the only team, so it's picked for them.
    expect(within(dialog).getByRole("checkbox", { name: "Claims" })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(changePerson).toHaveBeenCalledWith("p-kim", {
      roles: ["administrator", "project_team"],
      specialties: [],
      teams: ["claims"],
    });
  });

  it("shows your own roles, and leaves them to another admin", async () => {
    const { user } = open("people", { people: list });
    await user.click(await screen.findByRole("button", { name: "Change Jordan" }));
    const dialog = screen.getByRole("dialog", { name: "Change Jordan" });
    for (const box of within(dialog).getAllByRole("checkbox")) expect(box).toBeDisabled();
    expect(within(dialog).getByText(/Ask another admin/)).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Remove from arch-desk" })).toBeNull();
  });

  it("asks before removing someone, and shows why when it can't", async () => {
    const removePerson = vi.fn(() =>
      Promise.reject(new ApiError(409, "Someone has to be an admin.")),
    );
    const { user } = open("people", { people: list, removePerson });
    await user.click(await screen.findByRole("button", { name: "Change Sam" }));
    await user.click(screen.getByRole("button", { name: "Remove from arch-desk" }));
    expect(removePerson).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Remove Sam?" });
    await user.click(within(dialog).getByRole("button", { name: "Remove Sam" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("has to be an admin");
    await user.click(within(dialog).getByRole("button", { name: "Keep them" }));
    expect(screen.getByRole("dialog", { name: "Change Sam" })).toBeVisible();
  });

  it("makes a new sign-in link", async () => {
    const newLink = vi.fn(() => Promise.resolve(LINK));
    const { user } = open("people", { people: list, newLink });
    await user.click(await screen.findByRole("button", { name: "Change Sam" }));
    await user.click(screen.getByRole("button", { name: "Make a new sign-in link" }));
    expect(newLink).toHaveBeenCalledWith("p-tom");
    expect(await screen.findByRole("dialog", { name: "A sign-in link for Sam" })).toBeVisible();
  });
});

describe("a section that isn't there", () => {
  it("says so", () => {
    open("nothing-here", {});
    expect(screen.getByText(/no page here/)).toBeVisible();
  });
});
