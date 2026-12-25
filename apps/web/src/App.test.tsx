import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { TEST_ACCOUNTS } from "../../api/src/accounts";
import type { Me } from "./api";
import { App } from "./App";
import { portalOn, portalsOf } from "./portals";
import { address, someone } from "./test-utils/open";

// The browser's passkey prompt, faked: jsdom has none.
vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn(() => Promise.resolve({ id: "pk-1", type: "public-key" })),
  startRegistration: vi.fn(() => Promise.resolve({ id: "pk-2", type: "public-key" })),
}));
const TOKEN = "t".repeat(43);

// A fake server: the session lives in a variable, as the cookie would.
const JORDAN = { ...someone("administrator"), demo: true };
const SAM = { ...someone("project_team"), demo: true };
const ALEX = { ...someone("named_architect"), demo: true };
const GRACE = { ...someone("lead_reviewer"), demo: true };
const MEI = { ...someone("rules_owner"), demo: true };
const NIA = { ...someone("risk_audit"), demo: true };
// The server's own list, so a change there shows here.
const PEOPLE: Record<string, Me> = {
  "project-team": SAM,
  "named-architect": ALEX,
  "chief-architect": GRACE,
  "rules-owner": MEI,
  "risk-audit": NIA,
  administrator: JORDAN,
};
const ACCOUNTS = TEST_ACCOUNTS.map(({ key, label }) => ({
  ...{ key, label },
  name: PEOPLE[key]?.name ?? "Casey Morgan",
  company: "Acme Bank",
}));
let session: Me | null;
/** Who the next passkey signs in. */
let holder: Me;
/** Whether the session is recent enough to change who can do what. */
let fresh: boolean;
let down: boolean;
let demoGone: boolean;
/** Single sign-on is on, and theirs isn't the backup admin's passkey. */
let moves: boolean;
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
    const me = PEOPLE[body.account ?? ""];
    if (!me || demoGone) return json({ error: "That account doesn't exist." }, 404);
    signIn(me);
    return json(me);
  }
  if (route === "passkey") {
    if (what === "start") return json({ id: "c1", options: { challenge: "abc" } });
    if (moves)
      return json({ error: "Use your work login.", reason: "use-work-login", token: TOKEN }, 409);
    signIn(holder);
    return json({ ok: true });
  }
  if (route === "enrol") {
    if (body.token !== TOKEN)
      return json({ error: "This link has expired or has been used." }, 404);
    if (what === "check") return json({ name: holder.name, email: holder.email, passkey: !moves });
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
    const person = {
      ...SAM,
      id: "p-tom",
      teams: [],
      joined: true,
      workLogin: session.workLogin,
      lastActive: null,
      away: false,
    };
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
  demoGone = false;
  moves = false;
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
  it("offers a passkey first, then the portal's people", async () => {
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    const demo = await screen.findByRole("button", { name: /Continue as Alex.*Lead architect/ });
    const passkey = screen.getByRole("button", { name: "Sign in with a passkey" });
    expect(passkey).toBeEnabled();
    expect(passkey.compareDocumentPosition(demo)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole("button", { name: /^Continue as (Alex|Grace)/ })).toHaveLength(2);
    expect(screen.getByRole("link", { name: "All portals" })).toHaveAttribute("href", "/");
    expect(document.title).toBe("Sign in · arch-desk");
  });

  it.each([
    ["/requester", "Requester portal", /Continue as Sam.*Solution architect/, "Designs"],
    ["/reviewer", "Reviewer portal", /Continue as Alex.*Lead architect/, "Reviews"],
    ["/admin", "Admin portal", /Continue as Jordan.*Platform admin/, "Platform"],
  ])("signs in with one click at %s, the %s", async (path, portal, button, item) => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", path);
    render(<App />);
    expect(screen.getByText(portal)).toBeVisible();
    await user.click(await screen.findByRole("button", { name: button }));
    const main = await screen.findByRole("navigation", { name: "Main" });
    expect(within(main).getByRole("link", { name: item })).toBeVisible();
    expect(address()).toBe(path);
    expect(document.title).toContain(portal);
  });

  it.each([
    ["project_team", SAM, "/requester"],
    ["named_architect", ALEX, "/reviewer"],
    ["lead_reviewer", GRACE, "/reviewer"],
    ["rules_owner", MEI, "/reviewer#/standards"],
    ["risk_audit", NIA, "/reviewer#/governance"],
    ["administrator", JORDAN, "/admin"],
  ])(
    "takes %s to their own first page, and never through another portal's door",
    async (_role, me, first) => {
      const user = userEvent.setup();
      holder = me;
      for (const door of ["/sign-in", "/requester", "/reviewer", "/admin"]) {
        session = null;
        window.history.replaceState(null, "", door);
        const { unmount } = render(<App />);
        await user.click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
        if (door !== "/sign-in" && !portalsOf(me).includes(portalOn(door) ?? "architect")) {
          // That page stays a sign-in page, with a link to where they work.
          const own = await screen.findByRole("link", { name: /^Go to the .* portal$/ });
          expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
          await user.click(own);
        }
        await screen.findByRole("navigation", { name: "Main" });
        // An old rules owner's connection to the rules is in the Admin portal, so that door opens it.
        const here = me === MEI && door === "/admin" ? "/admin#/connections" : first;
        await waitFor(() => {
          expect(address()).toBe(here);
        });
        expect(screen.queryByRole("heading", { name: "There's no page here" })).toBeNull();
        unmount();
      }
    },
  );

  it("asks for someone else at another portal's door, and starts afresh as them", async () => {
    const user = userEvent.setup();
    session = SAM;
    window.history.replaceState(null, "", "/admin");
    render(<App />);
    expect(await screen.findByText(/Sam Rivera is signed in now/)).toBeVisible();
    expect(screen.getByText("Admin portal")).toBeVisible();
    await user.click(await screen.findByRole("button", { name: /^Continue as Jordan/ }));
    await screen.findByRole("navigation", { name: "Main" });
    expect(address()).toBe("/admin");
    expect(screen.getByRole("button", { name: /Jordan Lee/ })).toBeVisible();
    expect(screen.queryByText(/Sam Rivera/)).toBeNull();
  });

  it("shows the server's reason when a demo sign-in fails", async () => {
    const user = userEvent.setup();
    render(<App />);
    const button = await screen.findByRole("button", { name: /^Continue as Alex/ });
    demoGone = true;
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("That account doesn't exist.");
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
    await userEvent.setup().click(screen.getByRole("link", { name: "Platform" }));
    window.location.hash = "#/settings/people";
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  });
});

describe("a one-time link", () => {
  it("opens by itself when a passkey only takes them to their work login", async () => {
    moves = true;
    render(<App />);
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "Sign in with a passkey" }));
    expect(await screen.findByText(/arch-desk uses your work login now/)).toBeVisible();
    expect(window.location.hash).toBe(`#/enrol/${TOKEN}`);
    expect(screen.queryByRole("button", { name: /passkey/ })).toBeNull();
  });

  it("adds the first passkey, then leaves the address bar", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", `/sign-in#/enrol/${TOKEN}`);
    render(<App />);
    expect(await screen.findByText(/Hi Jordan\. This link adds a passkey/)).toBeVisible();
    await user.type(screen.getByLabelText("Name this passkey (optional)"), "Work laptop");
    await user.click(screen.getByRole("button", { name: "Add a passkey" }));
    expect(await screen.findByRole("heading", { name: /Jordan$/ })).toBeVisible();
    expect(startRegistration).toHaveBeenCalled();
    expect(address()).toBe("/admin");
  });

  it("opens even for someone who's signed in, and says when it has expired", async () => {
    session = SAM;
    window.history.replaceState(null, "", `/#/enrol/${"x".repeat(43)}`);
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This link has expired");
  });
});

describe("a change that needs a recent sign-in", () => {
  const removeSam = async () => {
    const user = userEvent.setup();
    session = JORDAN;
    fresh = false;
    window.history.replaceState(null, "", "/#/settings/people");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Change Sam Rivera" }));
    await user.click(screen.getByRole("button", { name: "Remove from arch-desk" }));
    await user.click(screen.getByRole("button", { name: "Remove Sam Rivera" }));
    await screen.findByRole("dialog", { name: "Sign in again" });
    expect(removed).toEqual([]);
    return user;
  };

  it("asks for one, then carries on by itself", async () => {
    const user = await removeSam();
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByText("Sam Rivera is removed.")).toBeVisible();
    expect(removed).toEqual(["p-tom"]);
  });

  it("takes the demo account in the demo", async () => {
    const user = await removeSam();
    await user.click(await screen.findByRole("button", { name: /^Continue as / }));
    expect(await screen.findByText("Sam Rivera is removed.")).toBeVisible();
  });

  it("changes nothing when it's cancelled, or the prompt is closed", async () => {
    const user = await removeSam();
    vi.mocked(startAuthentication).mockRejectedValueOnce(new Error("no"));
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The passkey didn't work.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign in again first.");
    expect(removed).toEqual([]);
  });

  it("doesn't carry on as someone else", async () => {
    const user = await removeSam();
    holder = SAM;
    await user.click(screen.getByRole("button", { name: "Use your passkey" }));
    expect(await screen.findByRole("heading", { name: "There's no page here" })).toBeVisible();
    expect(removed).toEqual([]);
  });
});
