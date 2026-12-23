import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { Me } from "./api";
import { App } from "./App";
import { someone } from "./test-utils/open";

// The browser's passkey prompt, faked: jsdom has none.
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(() => Promise.resolve({ id: "pk-1", type: "public-key" })),
  startRegistration: vi.fn(() => Promise.resolve({ id: "pk-2", type: "public-key" })),
}));
const TOKEN = "t".repeat(43);

// A fake server: the session lives in a variable, as the cookie would.
const JORDAN = { ...someone("administrator"), demo: true };
const TOM = { ...someone("project_team"), demo: true };
const ACCOUNTS = [
  { key: "project-team", label: "Project team", name: TOM.name },
  { key: "administrator", label: "Administrator", name: JORDAN.name },
];
let session: Me | null;
/** Who the next passkey signs in. */
let holder: Me;
/** Whether the session is recent enough to change who can do what. */
let fresh: boolean;
let down: boolean;
let removed: string[];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const signIn = (me: Me) => {
  session = me;
  fresh = true;
};

function serve(path: string, init?: RequestInit): Response {
  const body = (init?.body ? JSON.parse(init.body as string) : {}) as Record<string, string>;
  const [route = "", what = "", id = ""] = path.replace("/api/work/", "").split("/");
  if (route === "test-accounts") return json(ACCOUNTS);
  if (route === "test-sign-in") {
    const me = { "demo-user": TOM, "project-team": TOM, administrator: JORDAN }[body.account ?? ""];
    if (!me) return json({ error: "That demo account doesn't exist." }, 404);
    signIn(me);
    return json(me);
  }
  if (route === "passkey") {
    if (what === "start") return json({ id: "c1", options: { challenge: "abc" } });
    signIn(holder);
    return json({ ok: true });
  }
  if (route === "enrol") {
    if (body.token !== TOKEN)
      return json({ error: "This link has expired or has been used." }, 404);
    if (what === "check") return json({ name: holder.name, email: holder.email });
    if (what === "start") return json({ id: "c2", options: { challenge: "x" } });
    signIn(holder);
    return json({ ok: true });
  }
  if (!session) return json({ error: "Sign in to continue." }, 401);
  if (route === "me") return json(session);
  if (route === "settings" && what === "people") {
    if (init?.method === "DELETE") {
      if (!fresh) return json({ error: "Sign in again first.", reason: "sign-in-again" }, 403);
      removed.push(id);
      return new Response(null, { status: 204 });
    }
    const person = { ...TOM, id: "p-tom", teams: [], joined: true, workLogin: session.workLogin };
    return json({ people: removed.length ? [] : [person], teams: [], roles: [] });
  }
  return json({ error: "Not found." }, 404);
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  session = null;
  holder = JORDAN;
  fresh = true;
  down = false;
  removed = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string, init?: RequestInit) =>
      down ? Promise.reject(new TypeError("offline")) : Promise.resolve(serve(path, init)),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("signing in", () => {
  it("offers a passkey, and each role to try in the demo", async () => {
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in to arch-desk" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
    expect(await screen.findByRole("button", { name: "Try it as project team" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Try it as administrator" })).toBeEnabled();
    expect(screen.getByText("Everything in the demo is made up.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to the project page" })).toHaveAttribute(
      "href",
      "http://localhost:5172/",
    );
    expect(document.title).toBe("Sign in · arch-desk");
  });

  it("signs the demo user in with one click", async () => {
    const user = userEvent.setup();
    ACCOUNTS.unshift({ key: "demo-user", label: "Demo user", name: "Casey Morgan" });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Continue as Casey" }));
    ACCOUNTS.shift();
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
  });

  it("signs in to the demo as a role", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try it as project team" }));
    expect(await screen.findByRole("heading", { name: /^Good \w+, Tom$/ })).toHaveFocus();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
  });

  it("shows the server's reason when a demo sign-in fails", async () => {
    const user = userEvent.setup();
    ACCOUNTS.push({ key: "nobody", label: "Nobody", name: "No One" });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try it as nobody" }));
    ACCOUNTS.pop();
    expect(await screen.findByRole("alert")).toHaveTextContent("That demo account doesn't exist.");
  });

  it("signs in with a passkey, and goes straight in with a live session", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    await user.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByRole("heading", { name: /Jordan$/ })).toBeVisible();
    expect(startAuthentication).toHaveBeenCalledWith({ optionsJSON: { challenge: "abc" } });
    unmount();
    render(<App />);
    expect(await screen.findByRole("heading", { name: /Jordan$/ })).toBeVisible();
  });

  it("says so when the passkey prompt is closed, and lets you try again", async () => {
    const user = userEvent.setup();
    const closed = Object.assign(new Error("closed"), { name: "NotAllowedError" });
    vi.mocked(startAuthentication).mockRejectedValueOnce(closed);
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("closed or timed out");
    expect(screen.getByRole("button", { name: "Sign in with a passkey" })).toBeEnabled();
  });

  it("says when the server can't be reached", async () => {
    down = true;
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach the server");
  });

  it("comes back when the session has ended", async () => {
    session = JORDAN;
    render(<App />);
    await screen.findByRole("heading", { name: /Jordan$/ });
    session = null;
    await userEvent.setup().click(screen.getByRole("link", { name: "Settings" }));
    window.location.hash = "#/settings/people";
    expect(await screen.findByRole("heading", { name: "Sign in to arch-desk" })).toBeVisible();
  });
});

describe("a one-time link", () => {
  it("adds the first passkey, then leaves the address bar", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", `/#/enrol/${TOKEN}`);
    render(<App />);
    expect(await screen.findByText(/Hi Jordan\. This link adds a passkey/)).toBeVisible();
    await user.type(screen.getByLabelText("Name this passkey (optional)"), "Work laptop");
    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(await screen.findByRole("heading", { name: /Jordan$/ })).toBeVisible();
    expect(startRegistration).toHaveBeenCalled();
    expect(window.location.hash).toBe("#/home");
  });

  it("opens even for someone who's signed in, and says when it has expired", async () => {
    session = TOM;
    window.history.replaceState(null, "", `/#/enrol/${"x".repeat(43)}`);
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This link has expired");
  });
});

describe("a change that needs a recent sign-in", () => {
  const removeTom = async () => {
    const user = userEvent.setup();
    session = JORDAN;
    fresh = false;
    window.history.replaceState(null, "", "/#/settings/people");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Change Tom Walsh" }));
    await user.click(screen.getByRole("button", { name: "Remove from arch-desk" }));
    await user.click(screen.getByRole("button", { name: "Remove Tom Walsh" }));
    await screen.findByRole("dialog", { name: "Sign in again" });
    expect(removed).toEqual([]);
    return user;
  };

  it("asks for one, then carries on by itself", async () => {
    const user = await removeTom();
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByText("Tom Walsh is removed.")).toBeVisible();
    expect(removed).toEqual(["p-tom"]);
  });

  it("takes the demo account in the demo", async () => {
    const user = await removeTom();
    await user.click(await screen.findByRole("button", { name: "Use the demo account" }));
    expect(await screen.findByText("Tom Walsh is removed.")).toBeVisible();
  });

  it("changes nothing when it's cancelled, or the prompt is closed", async () => {
    const user = await removeTom();
    vi.mocked(startAuthentication).mockRejectedValueOnce(new Error("no"));
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The passkey didn't work.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign in again first.");
    expect(removed).toEqual([]);
  });

  it("doesn't carry on as someone else", async () => {
    const user = await removeTom();
    holder = TOM;
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByRole("heading", { name: "There's no page here" })).toBeVisible();
    expect(removed).toEqual([]);
  });
});
