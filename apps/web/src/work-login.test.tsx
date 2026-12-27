// Signing in with a work login, from the web app's side. The whole trip is in the API's tests.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SIGN_IN_PROBLEMS } from "../../api/src/sign-in-problems";
import type { Me, People } from "./api";
import { App } from "./App";
import { at, openApp, someone } from "./test-utils/open";
import { fakePasskeys } from "./test-utils/passkeys";
import { leave, returnToPlace, signInProblem, tellSignedInAgain } from "./work-login";

vi.mock("./work-login", async (original) => ({
  ...(await original<typeof import("./work-login")>()),
  leave: vi.fn(),
}));

const AWAY = "https://login.example/authorize?state=s1";
const JORDAN = someone("administrator", { workLogin: true });
let session: Me | null;
let fresh: boolean;
let sent: { path: string; body: unknown }[];
let available: boolean;
/** Whether a one-time link can add a passkey. */
let mayAdd: boolean;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function serve(path: string, init?: RequestInit): Response {
  const route = path.replace("/api/work/", "");
  if (init?.method === "POST")
    sent.push({ path: route, body: JSON.parse((init.body as string | undefined) ?? "{}") });
  if (route === "sign-in-options") return json({ workLogin: available });
  if (route === "sso/start") return json({ url: AWAY });
  if (route === "enrol/check")
    return json({ name: "Lee Park", email: "lee@x.example", passkey: mayAdd });
  if (!session) return json({ error: "Sign in to continue." }, 401);
  if (route === "me") return json(session);
  if (route === "sso/again") return json({ url: AWAY });
  if (route === "settings/project-teams") {
    return fresh
      ? json({ id: "cards", name: "Cards" })
      : json({ error: "Sign in again first.", reason: "sign-in-again" }, 403);
  }
  if (route === "settings/people") return json({ people: [], teams: [], roles: [] });
  return json({ error: "Not found." }, 404);
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  sessionStorage.clear();
  vi.mocked(leave).mockClear();
  session = null;
  fresh = true;
  available = true;
  mayAdd = true;
  sent = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string, init?: RequestInit) => Promise.resolve(serve(path, init))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("signing in with a work login", () => {
  it("goes to the organisation's sign-in, and comes back to the page they wanted", async () => {
    const user = userEvent.setup();
    at("designs/D-0001");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Sign in with your work login" }));
    expect(leave).toHaveBeenCalledWith(AWAY);
    expect(screen.getByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
    at("signed-in");
    returnToPlace();
    expect(window.location.hash).toBe("#/designs/D-0001");
    // Once. After that it's Home.
    at("signed-in");
    returnToPlace();
    expect(window.location.hash).toBe("");
  });

  it("isn't offered where it isn't set up", async () => {
    available = false;
    render(<App />);
    expect(await screen.findByRole("button", { name: "Sign in with a passkey" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /work login/ })).toBeNull();
  });

  it("says why it didn't work, in words for every reason the server has", async () => {
    at("sign-in/no-role");
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You don't have a role in arch-desk.",
    );
    // Trying again lets them pick another account there.
    await userEvent.click(await screen.findByRole("button", { name: /your work login/ }));
    expect(sent.at(-1)).toEqual({ path: "sso/start", body: { choose: true } });
    const general = signInProblem("something new");
    for (const each of SIGN_IN_PROBLEMS) expect(signInProblem(each)).not.toBe(general);
    expect(signInProblem("constructor")).toBe(general);
  });

  it("offers it on a one-time link, and never keeps the link", async () => {
    const user = userEvent.setup();
    const token = "t".repeat(43);
    at(`enrol/${token}`);
    render(<App />);
    expect(await screen.findByText(/any passkey you have here stops working/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Sign in with your work login" }));
    expect(sent.at(-1)).toEqual({ path: "sso/start", body: { token } });
    expect(sessionStorage).toHaveLength(0);
  });
});

describe("someone who has a passkey once single sign-on is on", () => {
  it("is only offered their work login on a one-time link", async () => {
    mayAdd = false;
    at(`enrol/${"t".repeat(43)}`);
    render(<App />);
    expect(await screen.findByText(/arch-desk uses your work login now/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in with your work login" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /passkey/ })).toBeNull();
  });

  it("is told before they have to, and can't add another", async () => {
    at("passkeys");
    openApp(someone("lead_reviewer", { mustMove: true }), {
      session: { ...fakePasskeys(), signInOptions: () => Promise.resolve({ workLogin: true }) },
    });
    expect(await screen.findByText(/Only the backup admin uses a passkey now/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add a passkey" })).toBeNull();
    expect(screen.getByRole("button", { name: "Move to your work login" })).toBeVisible();
  });
});

describe("signing in again with a work login", () => {
  const blocked = async (other: { location: { href: string }; close: () => void } | null) => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "open",
      vi.fn(() => other),
    );
    session = JORDAN;
    fresh = false;
    at("settings/people");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Add a user" }));
    await user.type(screen.getByRole("textbox", { name: "New project team" }), "Cards");
    await user.click(screen.getByRole("button", { name: "Add team" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign in again" });
    expect(within(dialog).queryByRole("button", { name: /passkey/ })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Use your work login" }));
    return { user, dialog };
  };

  it("does it in another window, then carries on by itself", async () => {
    const other = { location: { href: "" }, close: vi.fn() };
    await blocked(other);
    await vi.waitFor(() => {
      expect(other.location.href).toBe(AWAY);
    });
    fresh = true;
    tellSignedInAgain("ok");
    expect(await screen.findByRole("checkbox", { name: "Cards" })).toBeChecked();
  });

  it("says what went wrong there, or that the window was blocked", async () => {
    const { dialog } = await blocked({ location: { href: "" }, close: vi.fn() });
    await vi.waitFor(() => {
      expect(sent.at(-1)?.path).toBe("sso/again");
    });
    tellSignedInAgain("not-recent");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("signed in just now");
    vi.stubGlobal(
      "open",
      vi.fn(() => null),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Use your work login" }));
    expect(await within(dialog).findByText(/Allow pop-ups/)).toBeVisible();
  });
});

describe("someone with a work login", () => {
  it("has no passkeys page", async () => {
    at("passkeys");
    openApp(JORDAN);
    expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /Jordan/ }));
    expect(screen.getByText("Signed in with your work login")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Manage passkeys" })).toBeNull();
  });

  it("can be moved to from a passkey, through a one-time link", async () => {
    at("passkeys");
    openApp(someone("lead_reviewer"), {
      session: { ...fakePasskeys(), signInOptions: () => Promise.resolve({ workLogin: true }) },
    });
    await userEvent.click(await screen.findByRole("button", { name: "Move to your work login" }));
    await vi.waitFor(() => {
      expect(window.location.hash).toBe(`#/enrol/${"t".repeat(43)}`);
    });
  });

  it("is told when they're on no project team yet", () => {
    at("home");
    openApp(someone("project_team", { teams: [], workLogin: true }));
    expect(screen.getByText(/not on a project team yet/)).toBeVisible();
  });

  it("shows where their roles come from, and only their teams can change", async () => {
    const people: People = {
      people: [
        {
          id: "p-lee",
          name: "Lee Park",
          email: "lee@x.example",
          roles: ["project_team"],
          specialties: [],
          teams: [],
          joined: true,
          ...{ lastActive: null, away: false },
          workLogin: true,
        },
      ],
      teams: [{ id: "claims", name: "Claims", reviewer: null }],
      roles: [{ id: "project_team", name: "Solution architect", does: "Submits designs" }],
    };
    at("settings/people");
    openApp(someone("administrator"), { settings: { people: () => Promise.resolve(people) } });
    const row = (await screen.findByText("Lee Park")).closest("li") as HTMLElement;
    expect(row).toHaveTextContent("roles from their work login, on no project team yet");
    await userEvent.click(screen.getByRole("button", { name: "Change Lee Park" }));
    expect(screen.getByRole("checkbox", { name: /Solution architect/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Claims" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Reset their sign-in/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Remove from arch-desk" }));
    expect(screen.getByText(/take away their role in your organisation's directory/)).toBeVisible();
  });
});
