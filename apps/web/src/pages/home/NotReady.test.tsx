import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Me } from "../../api";
import { at, openApp, someone } from "../../test-utils/open";

const early = { setUp: false } as const;
const SAM = someone("project_team", early);
const ALEX = someone("named_architect", early);
const JORDAN = someone("administrator", early);
const TITLE = "arch-desk is still being set up";
const heading = () => screen.findByRole("heading", { level: 1, name: TITLE });

describe("before the standards are published", () => {
  it.each([
    ["requester", SAM, "Requester portal"],
    ["requests/D-0001", SAM, "Requester portal"],
    ["home", ALEX, "Architect portal"],
    ["decisions", ALEX, "Architect portal"],
    ["library", ALEX, "Architect portal"],
  ])("opens nothing at #/%s, and says who it waits for", async (page, me, portal) => {
    at(page);
    openApp(me);
    expect(await heading()).toBeVisible();
    expect(
      screen.getByText(new RegExp(`^The ${portal} opens once an administrator`)),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /to set it up/ })).toBeNull();
    expect(document.title).toBe(`Being set up · ${portal}`);
  });

  it("leaves the standards open for a rules owner, and a person's own passkeys", async () => {
    at("standards");
    const { unmount } = openApp(someone("rules_owner", early));
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
    expect(screen.queryByText(TITLE)).toBeNull();
    unmount();
    at("passkeys");
    openApp(SAM, {
      session: {
        passkeys: () => Promise.resolve([]),
        signInOptions: () => Promise.resolve({ workLogin: false }),
      },
    });
    expect(await screen.findByRole("heading", { level: 1, name: /passkeys/i })).toBeVisible();
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("sends someone who can set it up to where that's done", async () => {
    at("home");
    const both: Me = {
      ...ALEX,
      roles: ["named_architect", "administrator"],
      can: [...ALEX.can, ...JORDAN.can],
    };
    openApp(both);
    expect(await screen.findByRole("link", { name: "Finish setup" })).toHaveAttribute(
      "href",
      "#/overview",
    );
  });

  it("signs in as the administrator, in a demo", async () => {
    at("requester");
    const testSignIn = vi.fn(() => Promise.resolve(JORDAN));
    const account = { label: "Platform administrator", company: "Financial Group" };
    const testAccounts = () =>
      Promise.resolve([
        { ...account, key: "project-team", name: "Sam Rivera" },
        { ...account, key: "administrator", name: "Jordan Lee" },
      ]);
    const { onMe } = openApp({ ...SAM, demo: true }, { session: { testAccounts, testSignIn } });
    // The address has changed by the time the app hears who it is now.
    let place = "";
    onMe.mockImplementation(() => {
      place = window.location.hash;
    });
    const button = await screen.findByRole("button", { name: "Continue as Jordan to set it up" });
    await userEvent.setup().click(button);
    expect(testSignIn).toHaveBeenCalledWith("administrator");
    expect(onMe).toHaveBeenLastCalledWith(JORDAN);
    expect(place).toBe("#/overview");
  });

  it("looks again by itself, and opens once they are", async () => {
    at("requester");
    const ready = { ...SAM, setUp: true };
    const { onMe } = openApp(SAM, { session: { me: () => Promise.resolve(ready) } });
    await vi.waitFor(() => {
      expect(onMe).toHaveBeenCalledWith(ready);
    });
  });
});

it("opens the portal once arch-desk is set up", async () => {
  at("requester");
  openApp({ ...SAM, setUp: true });
  expect(await screen.findByText("What are you designing?")).toBeVisible();
  expect(screen.queryByText(TITLE)).toBeNull();
});
