import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiError, type Customers, type FlagChange, type Me } from "../api";
import { Desk } from "./Desk";
import { parseDeskPage } from "./routes";

const ALEX: Me = {
  name: "Alex Reid",
  email: "alex@arcvault.example",
  architect: true,
  memberships: [],
};

let data: Customers;
let log: FlagChange[];
let refuse: string | null;

const setFeature = vi.fn((org: string, feature: string, on: boolean, reason: string) => {
  if (refuse) return Promise.reject(new ApiError(400, refuse));
  const customer = data.customers.find((each) => each.id === org);
  if (customer) {
    customer.features = on
      ? [...customer.features, feature]
      : customer.features.filter((each) => each !== feature);
  }
  const change = {
    at: "2026-12-05T01:00:00.000Z",
    by: "Alex Reid",
    orgId: org,
    feature,
    on,
    reason,
  };
  log = [change, ...log];
  return Promise.resolve(change);
});
const signOut = vi.fn(() => Promise.resolve());
let failLoad = false;

function fakeApi(): Api {
  return {
    side: "desk",
    me: vi.fn(),
    org: vi.fn(),
    testAccounts: vi.fn(),
    testSignIn: vi.fn(),
    signOut,
    customers: vi.fn(() =>
      failLoad
        ? Promise.reject(new ApiError(500, "Something went wrong."))
        : Promise.resolve(structuredClone(data)),
    ),
    changes: vi.fn(() => Promise.resolve([...log])),
    modules: vi.fn(() =>
      Promise.resolve([
        {
          id: "ai-security-review",
          name: "AI security review",
          kind: "module" as const,
          package: { id: "01", name: "Cloud and AI security assessment" },
          siteModules: [
            { id: "1A", name: "AI red teaming" },
            { id: "3A", name: "Threat modelling" },
          ],
        },
        {
          id: "essential-eight",
          name: "Essential Eight assessment",
          kind: "module" as const,
          package: { id: "04", name: "IRAP preparation" },
          siteModules: [{ id: "4A", name: "Essential Eight assessment" }],
        },
        {
          id: "trust-page",
          name: "Trust page",
          kind: "feature" as const,
          package: null,
          siteModules: [],
        },
      ]),
    ),
    setFeature,
  };
}

function go(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", "/desk");
  data = {
    features: ["ai-security-review", "essential-eight", "trust-page"],
    customers: [
      { id: "health-assist", name: "Health Assist (sample)", features: ["ai-security-review"] },
      {
        id: "bank-assist",
        name: "Bank Assist (sample)",
        features: ["ai-security-review", "trust-page"],
      },
    ],
  };
  log = [];
  refuse = null;
  failLoad = false;
  vi.clearAllMocks();
});

describe("the desk", () => {
  it("opens Home with the desk's own nav", async () => {
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Welcome, Alex" })).toHaveFocus();
    const nav = screen.getByRole("navigation", { name: "Desk" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Home", "Customers", "Runs", "Sign-off", "Agents", "Settings"]);
  });

  it("shows unbuilt pages as coming soon, and an unknown page as missing", async () => {
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    go("#/sign-off");
    expect(await screen.findByRole("heading", { name: "Sign-off" })).toBeInTheDocument();
    expect(screen.getByText(/go with conditions/)).toBeInTheDocument();
    go("#/nowhere");
    expect(
      await screen.findByRole("heading", { name: "There's no page here" }),
    ).toBeInTheDocument();
  });

  it("signs out", async () => {
    const user = userEvent.setup();
    const onSignedOut = vi.fn();
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={onSignedOut} />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    expect(onSignedOut).toHaveBeenCalled();
  });
});

describe("customers and module switches", () => {
  it("shows each customer's modules as switches", async () => {
    window.history.replaceState(null, "", "/desk#/customers");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const trust = await screen.findByRole("switch", {
      name: "Trust page for Bank Assist (sample)",
    });
    expect(trust).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Essential Eight assessment for Health Assist (sample)" }),
    ).not.toBeChecked();
    expect(screen.getByText("No changes yet.")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /AI security review/ })).toHaveTextContent(
      "01 · 1A · 3A",
    );
  });

  it("asks why, then switches the module and logs it", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/desk#/customers");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const trust = await screen.findByRole("switch", {
      name: "Trust page for Bank Assist (sample)",
    });
    await user.click(trust);
    expect(
      screen.getByRole("heading", { name: "Turn Trust page off for Bank Assist (sample)?" }),
    ).toBeInTheDocument();
    const why = screen.getByLabelText("Why? This goes in the log.");
    expect(why).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Say why");
    expect(setFeature).not.toHaveBeenCalled();

    await user.type(why, "Not published yet");
    await user.click(screen.getByRole("button", { name: "Turn off" }));
    expect(setFeature).toHaveBeenCalledWith(
      "bank-assist",
      "trust-page",
      false,
      "Not published yet",
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Trust page is now off for Bank Assist (sample).",
    );
    expect(
      screen.getByRole("switch", { name: "Trust page for Bank Assist (sample)" }),
    ).not.toBeChecked();
    expect(screen.getByText("Not published yet")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Trust page for Bank Assist (sample)" }),
    ).toHaveFocus();
  });

  it("cancels without changing anything", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/desk#/customers");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const switchButton = await screen.findByRole("switch", {
      name: "Essential Eight assessment for Health Assist (sample)",
    });
    await user.click(switchButton);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Why? This goes in the log.")).not.toBeInTheDocument();
    expect(switchButton).toHaveFocus();
    expect(setFeature).not.toHaveBeenCalled();
  });

  it("shows the API's reason when a change is refused", async () => {
    const user = userEvent.setup();
    refuse = "No such module.";
    window.history.replaceState(null, "", "/desk#/customers");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(
      await screen.findByRole("switch", {
        name: "Essential Eight assessment for Health Assist (sample)",
      }),
    );
    await user.type(screen.getByLabelText("Why? This goes in the log."), "Starting E8");
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No such module.");
  });

  it("says when customers won't load", async () => {
    failLoad = true;
    window.history.replaceState(null, "", "/desk#/customers");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });
});

describe("desk routes", () => {
  it("reads the page from the hash", () => {
    expect(parseDeskPage("")).toBe("home");
    expect(parseDeskPage("#/customers")).toBe("customers");
    expect(parseDeskPage("#/runs/12")).toBe("runs");
  });
});
