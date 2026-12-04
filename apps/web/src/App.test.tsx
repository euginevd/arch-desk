import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

// A fake API: each side's session lives in a variable, as the cookie would.
interface Person {
  name: string;
  email: string;
  architect: boolean;
  memberships: { org: { id: string; name: string }; role: string }[];
}

const HEALTH = { id: "health-assist", name: "Health Assist (sample)" };
const BANK = { id: "bank-assist", name: "Bank Assist (sample)" };
const FEATURES: Record<string, string[]> = {
  "health-assist": ["ai-security-review"],
  "bank-assist": ["ai-security-review", "trust-page"],
};
const ORG = HEALTH;
const PEOPLE: Record<string, Person> = {
  "customer-admin": {
    name: "Priya Natarajan",
    email: "priya@health-assist.example",
    architect: false,
    memberships: [
      { org: HEALTH, role: "customer_admin" },
      { org: BANK, role: "customer_member" },
    ],
  },
  "customer-member": {
    name: "Tom Walsh",
    email: "tom@health-assist.example",
    architect: false,
    memberships: [{ org: HEALTH, role: "customer_member" }],
  },
  architect: {
    name: "Alex Reid",
    email: "alex@arcvault.example",
    architect: true,
    memberships: [],
  },
};

const ACCOUNTS = {
  app: [
    { key: "customer-admin", label: "Customer admin", name: "Priya Natarajan", org: ORG.name },
    { key: "customer-member", label: "Customer member", name: "Tom Walsh", org: ORG.name },
  ],
  desk: [{ key: "architect", label: "Architect", name: "Alex Reid", org: null }],
};

let sessions: Record<string, Person | null>;
let down: boolean;
let refuseSignIn: boolean;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  sessions = { app: null, desk: null };
  down = false;
  refuseSignIn = false;
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      if (down) return Promise.reject(new TypeError("offline"));
      const [, , side = "", route = "", orgId = ""] = input.split("/");
      if (route === "orgs") {
        const membership = sessions[side]?.memberships.find((each) => each.org.id === orgId);
        return Promise.resolve(
          membership
            ? json({ ...membership, features: FEATURES[orgId] })
            : json({ error: "You're not a member of that organisation." }, 403),
        );
      }
      if (route === "me") {
        const person = sessions[side];
        return Promise.resolve(
          person ? json(person) : json({ error: "Sign in to continue." }, 401),
        );
      }
      if (route === "test-accounts") {
        return Promise.resolve(json(ACCOUNTS[side as "app" | "desk"]));
      }
      if (route === "test-sign-in") {
        const { account } = JSON.parse(init?.body as string) as { account: string };
        const person = refuseSignIn ? undefined : PEOPLE[account];
        if (!person)
          return Promise.resolve(json({ error: "That demo account doesn't exist." }, 404));
        sessions[side] = person;
        return Promise.resolve(json(person));
      }
      if (route === "sign-out") {
        sessions[side] = null;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(json({ error: "Not found." }, 404));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("customer sign-in", () => {
  it("shows the customer card and both demo accounts", async () => {
    render(<App pathname="/app" />);
    expect(
      await screen.findByRole("heading", { name: "Sign in to your organisation" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Try it as customer admin" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Try it as customer member" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Back to the project page" })).toHaveAttribute(
      "href",
      "http://localhost:5172/",
    );
    expect(screen.getByText("app.arcvault.com.au")).toBeInTheDocument();
  });

  it("signs in a demo account, then signs out again", async () => {
    const user = userEvent.setup();
    render(<App pathname="/app" />);
    await user.click(await screen.findByRole("button", { name: "Try it as customer admin" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Priya" })).toHaveFocus();
    expect(screen.getByRole("navigation", { name: "Console" })).toBeInTheDocument();
    expect(document.title).toBe("Customer console · ArcVault desk");

    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      await screen.findByRole("heading", { name: "Sign in to your organisation" }),
    ).toBeInTheDocument();
    expect(sessions.app).toBeNull();
  });

  it("asks for a real email before anything else", async () => {
    const user = userEvent.setup();
    render(<App pathname="/app" />);
    await user.click(await screen.findByRole("button", { name: "Email me a sign-in code" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your work email");
    expect(screen.getByLabelText("Work email")).toHaveAttribute("aria-invalid", "true");

    await user.type(screen.getByLabelText("Work email"), "sam@example.com.au");
    await user.click(screen.getByRole("button", { name: "Email me a sign-in code" }));
    expect(screen.getByRole("status")).toHaveTextContent("Email sign-in isn't connected yet");
  });

  it("says plainly that passkeys and Microsoft aren't connected yet", async () => {
    const user = userEvent.setup();
    render(<App pathname="/app" />);
    await user.click(await screen.findByRole("button", { name: "Use a passkey" }));
    expect(screen.getByRole("status")).toHaveTextContent("Passkey sign-in isn't connected yet");
    await user.click(screen.getByRole("button", { name: "Sign in with Microsoft" }));
    expect(screen.getByRole("status")).toHaveTextContent("Microsoft sign-in isn't connected yet");
  });

  it("goes straight to the console with a live session", async () => {
    sessions.app = PEOPLE["customer-member"] ?? null;
    render(<App pathname="/app" />);
    expect(await screen.findByRole("heading", { name: "Welcome, Tom" })).toBeInTheDocument();
  });

  it("says when the server can't be reached", async () => {
    down = true;
    render(<App pathname="/app" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach the server");
  });
});

describe("architect sign-in", () => {
  it("shows the architect card, Entra ID and the audit note", async () => {
    render(<App pathname="/desk" />);
    expect(await screen.findByRole("heading", { name: "Architect sign-in" })).toBeInTheDocument();
    expect(screen.getByText(/phishing-resistant MFA/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Work email")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Try it as architect" })).toBeEnabled();
  });

  it("signs the architect in to the desk, separately from the customer console", async () => {
    const user = userEvent.setup();
    sessions.app = PEOPLE["customer-admin"] ?? null;
    render(<App pathname="/desk/customers" />);
    await user.click(await screen.findByRole("button", { name: "Try it as architect" }));
    expect(await screen.findByRole("heading", { name: "Welcome, Alex" })).toBeInTheDocument();
    expect(screen.getAllByText("Architect desk").length).toBeGreaterThan(0);
    expect(document.title).toBe("Architect desk · ArcVault desk");
  });

  it("says plainly that Entra ID isn't connected yet", async () => {
    const user = userEvent.setup();
    render(<App pathname="/desk" />);
    await user.click(
      await screen.findByRole("button", { name: "Sign in with Microsoft Entra ID" }),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Entra ID sign-in isn't connected yet");
  });

  it("shows the API's reason when a demo sign-in fails", async () => {
    const user = userEvent.setup();
    refuseSignIn = true;
    render(<App pathname="/desk" />);
    await user.click(await screen.findByRole("button", { name: "Try it as architect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That demo account doesn't exist.");
    expect(screen.getByRole("button", { name: "Try it as architect" })).toBeEnabled();
  });
});

describe("the bare address", () => {
  it("opens the customer console", async () => {
    render(<App pathname="/" />);
    expect(
      await screen.findByRole("heading", { name: "Sign in to your organisation" }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/app");
  });
});
