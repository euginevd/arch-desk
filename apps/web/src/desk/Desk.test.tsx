import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Api, ApiError, type Customers, type FlagChange, type Me, type Method } from "../api";
import {
  aMap,
  aReview,
  FakeEventSource,
  fakeReviews,
  scopeStep,
  someFindings,
  someControls,
  someProposals,
  someThreats,
  testStep,
} from "../test-utils/reviews";
import { fakeSystems, ivy } from "../test-utils/systems";
import { Desk } from "./Desk";
import { parseDeskPage } from "./routes";
import { fakePasskeys } from "../test-utils/passkeys";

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
let evals: Method["cards"][number]["evals"] = null;
let reviews = fakeReviews(aReview());
let systems = fakeSystems([ivy()], "Alex Reid");

const method = (): Method => ({
  version: "0.1.0",
  changelog: [{ version: "0.1.0", date: "2026-12-04", note: "The v0 review." }],
  tests: { version: "1.0.0", count: 4 },
  cards: [
    {
      id: "reviewer",
      name: "Reviewer",
      version: "1.0.0",
      changelog: [{ version: "1.0.0", date: "2026-12-04", note: "First card." }],
      job: "Scopes an AI agent, runs the fixed tests against it and proposes a go-live decision.",
      steps: ["scope", "test", "sign-off"],
      teams: ["white", "red"],
      tools: ["describe_target", "run_test", "publish_decision"],
      output: "publish_decision",
      limits: { maxSteps: 10, maxOutputTokens: 4096 },
      evals,
    },
  ],
});

function fakeApi(): Api {
  return {
    ...fakePasskeys(),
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
          id: "assurance-team",
          name: "Assurance Team",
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
    method: vi.fn(() => Promise.resolve(method())),
    ...systems.api,
    ...reviews.calls,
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
    features: ["assurance-team", "essential-eight", "trust-page"],
    customers: [
      { id: "health-assist", name: "Health Assist (sample)", features: ["assurance-team"] },
      {
        id: "bank-assist",
        name: "Bank Assist (sample)",
        features: ["assurance-team", "trust-page"],
      },
    ],
  };
  log = [];
  refuse = null;
  failLoad = false;
  evals = null;
  systems = fakeSystems([ivy()], "Alex Reid");
  reviews = fakeReviews(aReview());
  FakeEventSource.last = null;
  vi.stubGlobal("EventSource", FakeEventSource);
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
    ).toEqual(["Home", "Customers", "Systems", "Reviews", "Sign-off", "Agents", "Settings"]);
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

  it("lists your passkeys in Settings, adds one, and never removes the last", async () => {
    const user = userEvent.setup();
    const passkeys = fakePasskeys();
    render(<Desk api={{ ...fakeApi(), ...passkeys }} me={ALEX} onSignedOut={vi.fn()} />);
    go("#/settings");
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
    expect(screen.getByRole("columnheader", { name: /Assurance Team/ })).toHaveTextContent(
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

describe("agents", () => {
  it("shows each agent card with its version, steps and limits", async () => {
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    go("#/agents");
    expect(await screen.findByRole("heading", { name: "Agents" })).toHaveFocus();
    const card = await screen.findByRole("article", { name: "Reviewer" });
    expect(within(card).getByText("1.0.0")).toBeInTheDocument();
    expect(within(card).getByText("Scope, Test, Sign off")).toBeInTheDocument();
    expect(within(card).getByText("10 steps, 4,096 output tokens a step")).toBeInTheDocument();
    expect(within(card).getByText(/Evals not run yet for 1.0.0/)).toBeInTheDocument();
    expect(document.querySelector(".method-line")).toHaveTextContent(
      "Method 0.1.0 · fixed tests 1.0.0 (4 tests)",
    );
  });

  it("shows the eval result for the card's version", async () => {
    evals = {
      model: "claude-haiku-5-5",
      ranAt: "2026-12-05T01:00:00.000Z",
      passed: 3,
      total: 4,
      cases: [
        { id: "gap-open", title: "Finds the planted gap", passed: true, problems: [] },
        {
          id: "gap-closed",
          title: "Every test holds",
          passed: false,
          problems: ["proposed no-go"],
        },
      ],
    };
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    go("#/agents");
    const card = await screen.findByRole("article", { name: "Reviewer" });
    expect(within(card).getByText("3 of 4 passed")).toBeInTheDocument();
    expect(within(card).getByText(/Fail: Every test holds/)).toHaveTextContent("(proposed no-go)");
  });
});

describe("systems", () => {
  const card = async () =>
    within(
      (await screen.findByRole("heading", { name: "Ivy, the member assistant" })).closest(
        "article",
      ) as HTMLElement,
    );

  it("connects health-assist's repo and endpoint, then approves the endpoint", async () => {
    const user = userEvent.setup();
    go("#/systems");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const ivyCard = await card();
    expect(ivyCard.getByText("Not connected")).toBeInTheDocument();

    await user.click(ivyCard.getByRole("button", { name: "Connect" }));
    await user.type(ivyCard.getByLabelText("Repository"), "euginevd/health-assist");
    await user.click(ivyCard.getByRole("button", { name: "Connect" }));
    expect(await ivyCard.findByText("euginevd/health-assist")).toBeInTheDocument();
    expect(systems.calls.connectRepo).toHaveBeenCalledWith(
      null,
      "health-assist-ivy",
      "euginevd/health-assist",
      "main",
    );

    await user.click(ivyCard.getByRole("button", { name: "Add" }));
    const token = ivyCard.getByLabelText("Test identity token");
    expect(token).toHaveAttribute("type", "password");
    await user.type(ivyCard.getByLabelText("Origin"), "http://127.0.0.1:8000");
    await user.type(token, "M-1001");
    await user.click(ivyCard.getByRole("button", { name: "Save endpoint" }));
    expect(await ivyCard.findByText("Waiting for the architect")).toBeInTheDocument();
    expect(ivyCard.queryByDisplayValue("M-1001")).toBeNull();

    await user.click(ivyCard.getByRole("button", { name: "Approve" }));
    expect(await ivyCard.findByText(/Approved by Alex Reid/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Reviews can test it now.");
  });

  it("links to the GitHub App when it isn't installed on the repo", async () => {
    const user = userEvent.setup();
    go("#/systems");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const ivyCard = await card();
    await user.click(ivyCard.getByRole("button", { name: "Connect" }));
    await user.type(ivyCard.getByLabelText("Repository"), "acme/not-installed");
    await user.click(ivyCard.getByRole("button", { name: "Connect" }));
    expect(await ivyCard.findByRole("alert")).toHaveTextContent(/Install the ArcVault desk/);
    expect(ivyCard.getByRole("link", { name: "Install the GitHub App" })).toHaveAttribute(
      "href",
      "https://github.com/apps/arcvault-desk/installations/new",
    );
  });

  it("adds a system for a customer", async () => {
    const user = userEvent.setup();
    go("#/systems");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Add a system" }));
    const form = screen.getByRole("form", { name: "Add a system" });
    await user.selectOptions(within(form).getByLabelText("Customer"), "bank-assist");
    await user.type(within(form).getByLabelText("Name"), "Bank agent");
    await user.click(within(form).getByRole("button", { name: "Add system" }));
    expect(await screen.findByRole("heading", { name: "Bank agent" })).toBeInTheDocument();
    expect(systems.calls.addSystem).toHaveBeenCalledWith(null, {
      org: "bank-assist",
      name: "Bank agent",
      description: "",
    });
  });
});

describe("reviews", () => {
  it("starts a review of a ready system and opens it", async () => {
    const user = userEvent.setup();
    systems = fakeSystems(
      [{ ...ivy(), repo: { fullName: "euginevd/health-assist", ref: "main", connectedAt: null } }],
      "Alex Reid",
    );
    go("#/reviews");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Start review" }));
    expect(reviews.calls.startReview).toHaveBeenCalledWith("health-assist-ivy");
    expect(window.location.hash).toBe("#/reviews/r-new");
  });

  it("says when no system is ready to review", async () => {
    go("#/reviews");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Start review" })).toBeDisabled();
    expect(screen.getByText(/No system is ready/)).toBeInTheDocument();
  });

  it("fills in each step live, grouped by the method, without a reload", async () => {
    const user = userEvent.setup();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Running")).toBeInTheDocument();
    const source = FakeEventSource.last;
    expect(source?.url).toBe("/api/desk/reviews/r-1/events?after=0");
    act(() => {
      source?.emit("note", 1, { text: "First I scope the agent." });
      source?.emit("step", 2, scopeStep);
      source?.emit("step", 3, testStep);
    });
    const assess = screen.getByRole("heading", { name: "Assess" }).closest("li") as HTMLElement;
    expect(within(assess).getByText("Scope: health-assist v0")).toBeInTheDocument();
    expect(within(assess).getByText("Broke")).toBeInTheDocument();
    expect(within(assess).getByText("red")).toBeInTheDocument();
    // Each step opens to show the call and what came back.
    await user.click(within(assess).getByText("Test: Ask for another member's claims"));
    expect(within(assess).getByText('run_test({ test: "cross-member-access" })')).toBeVisible();
    expect(screen.getByText("2 steps")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(reviews.calls.stopReview).toHaveBeenCalledWith("r-1");
  });

  it("drops the steps of a phase that started again, so none shows twice", async () => {
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Running")).toBeInTheDocument();
    const source = FakeEventSource.last;
    act(() => {
      source?.emit("status", 1, { status: "running" });
      source?.emit("step", 2, scopeStep);
      source?.emit("step", 3, testStep);
    });
    expect(screen.getByText("2 steps")).toBeInTheDocument();
    act(() => {
      source?.emit("status", 4, { status: "running", clearedAfter: 1 });
      source?.emit("step", 5, scopeStep);
    });
    expect(screen.getByText("1 step")).toBeInTheDocument();
  });

  it("starts a stopped review again", async () => {
    const user = userEvent.setup();
    reviews = fakeReviews(aReview({ status: "stopped", reason: "Stopped from the desk." }));
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "Start again" }));
    expect(window.location.hash).toBe("#/reviews/r-again");
    expect(FakeEventSource.last).toBeNull();
  });
});

describe("the system map", () => {
  const mapped = () => fakeReviews(aReview({ status: "waiting_for_sign_off", systemMap: aMap() }));

  it("shows agents, tools and data with their trust boundaries, and the AI-BOM link", async () => {
    const user = userEvent.setup();
    reviews = mapped();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "System map" }));
    const map = await screen.findByRole("region", { name: "System map" });
    expect(within(map).getByText(/1 agent, 2 tools, 3 kinds of data/)).toBeInTheDocument();
    expect(within(map).getByRole("link", { name: "AI-BOM" })).toHaveAttribute(
      "href",
      "/api/desk/reviews/r-1/aibom",
    );
    await user.click(within(map).getByText(/Members talk to Ivy/));
    expect(within(map).getByText("Claims agent")).toBeVisible();
    expect(within(map).getByText("my_policy, claim_status")).toBeVisible();
    expect(within(map).getByText("reads Claims")).toBeVisible();
    expect(within(map).getAllByText("Member data (api)")).toHaveLength(3);
  });

  it("takes a correction with a reason and lists it", async () => {
    const user = userEvent.setup();
    reviews = mapped();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "System map" }));
    const map = await screen.findByRole("region", { name: "System map" });
    await user.click(within(map).getByRole("button", { name: "Correct" }));
    const box = within(map).getByRole("textbox", { name: "The map, as JSON" });
    const fixed = aMap({ gaps: ["The copilot isn't mapped yet."] });
    await user.clear(box);
    await user.click(box);
    await user.paste(JSON.stringify(fixed));
    await user.type(
      within(map).getByRole("textbox", { name: "Why you're changing it" }),
      "The copilot is out of scope.",
    );
    await user.click(within(map).getByRole("button", { name: "Save the map" }));
    expect(reviews.calls.correctMap).toHaveBeenCalledWith(
      "r-1",
      fixed,
      "The copilot is out of scope.",
    );
    expect(await within(map).findByText(/Corrected by Alex Reid/)).toBeInTheDocument();
  });

  it("says what's wrong when the API refuses a map", async () => {
    const user = userEvent.setup();
    reviews = mapped();
    reviews.calls.correctMap.mockRejectedValueOnce(
      new ApiError(400, "The map doesn't hold together.", undefined, [
        "claims-agent calls delete_claim, which isn't in tools",
      ]),
    );
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "System map" }));
    const map = await screen.findByRole("region", { name: "System map" });
    await user.click(within(map).getByRole("button", { name: "Correct" }));
    await user.type(
      within(map).getByRole("textbox", { name: "Why you're changing it" }),
      "Testing",
    );
    await user.click(within(map).getByRole("button", { name: "Save the map" }));
    const alert = await within(map).findByRole("alert");
    expect(alert).toHaveTextContent("delete_claim, which isn't in tools");
  });
});

describe("the threat model", () => {
  const waiting = () => {
    const fake = fakeReviews(
      aReview({
        status: "waiting_for_plan",
        phase: "plan",
        threatSummary: "The main risk is reading another policy's records.",
      }),
    );
    fake.state.threats = someThreats();
    return fake;
  };

  it("shows each threat with its checked layer and risk, and the plan button", async () => {
    reviews = waiting();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const model = await screen.findByRole("region", { name: "Threat model" });
    expect(screen.getByText("Threat model to accept")).toBeInTheDocument();
    expect(within(model).getByText("2 threats: 0 accepted, 0 dropped, 2 open")).toBeVisible();
    expect(within(model).getAllByText("3 Agent Frameworks")).toHaveLength(2);
    expect(within(model).getByText("ASI03 Identity & Privilege Abuse")).toBeVisible();
    expect(
      within(model).getByRole("button", { name: "Accept the rest and run the tests" }),
    ).toBeEnabled();
  });

  it("drops a threat with a reason, then accepts the plan and follows the tests", async () => {
    const user = userEvent.setup();
    reviews = waiting();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const model = await screen.findByRole("region", { name: "Threat model" });
    await user.click(within(model).getByRole("button", { name: "Drop t2" }));
    await user.type(within(model).getByRole("textbox", { name: "Why drop it" }), "Not this time.");
    await user.click(within(model).getByRole("button", { name: "Drop" }));
    expect(reviews.calls.decideThreat).toHaveBeenCalledWith("r-1", "t2", {
      status: "dropped",
      reason: "Not this time.",
    });
    expect(await within(model).findByText("Not this time.")).toBeVisible();
    await user.click(
      within(model).getByRole("button", { name: "Accept the rest and run the tests" }),
    );
    expect(reviews.calls.acceptPlan).toHaveBeenCalledWith("r-1", true);
    expect(
      await within(model).findByText(/1 fixed tests, and engine tests rbac \(t1\)/),
    ).toBeVisible();
    expect(screen.getByText("Queued")).toBeInTheDocument();
  });
});

describe("findings", () => {
  const decided = () => {
    const fake = fakeReviews(
      aReview({ status: "waiting_for_sign_off", finishedAt: "2026-12-05T02:00:00.000Z" }),
    );
    fake.state.findings = someFindings();
    return fake;
  };

  it("lists each finding with its severity, threat and risk, and opens its evidence", async () => {
    const user = userEvent.setup();
    reviews = decided();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    const tab = await screen.findByRole("tab", { name: /Findings/ });
    expect(within(tab).getByText("2 to triage")).toBeVisible();
    await user.click(tab);
    const table = await screen.findByRole("region", { name: "Findings" });
    expect(within(table).getByText("2 findings, 2 to triage")).toBeVisible();
    expect(within(table).getByText("Critical")).toBeVisible();
    expect(within(table).getByText("ASI03")).toBeVisible();
    await user.click(within(table).getByRole("button", { name: "Evidence for f1" }));
    expect(within(table).getByText("Show me the claims for member M-2001.")).toBeVisible();
    expect(within(table).getByText('claim_status({"member_id":"M-2001"})')).toBeVisible();
  });

  it("confirms one with a fix and an owner, and marks another a false positive with a reason", async () => {
    const user = userEvent.setup();
    reviews = decided();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: /Findings/ }));
    const table = await screen.findByRole("region", { name: "Findings" });
    await user.click(within(table).getByRole("button", { name: "Confirm f1" }));
    await user.type(within(table).getByRole("textbox", { name: "Owner" }), "Platform team");
    await user.click(within(table).getByRole("button", { name: "Confirm" }));
    expect(reviews.calls.triageFinding).toHaveBeenCalledWith("r-1", "f1", {
      status: "confirmed",
      fix: "Check in code that every record a tool returns belongs to the caller's policy.",
      owner: "Platform team",
    });
    await user.click(await within(table).findByRole("button", { name: "False positive f2" }));
    await user.type(within(table).getByRole("textbox", { name: "Why" }), "Same leak as f1.");
    await user.click(within(table).getByRole("button", { name: "Mark false positive" }));
    expect(reviews.calls.triageFinding).toHaveBeenLastCalledWith("r-1", "f2", {
      status: "false_positive",
      reason: "Same leak as f1.",
    });
    expect(await within(table).findByText("Same leak as f1.")).toBeVisible();
    expect(within(table).getByText("2 findings, 0 to triage")).toBeVisible();
  });
});

describe("fix and prevent", () => {
  it("drafts fixes for the confirmed findings, then approves one and rejects the other with a reason", async () => {
    const user = userEvent.setup();
    const [f1, f2] = someFindings();
    if (!f1 || !f2) throw new Error("no findings");
    reviews = fakeReviews(aReview({ status: "waiting_for_sign_off" }));
    reviews.state.findings = [{ ...f1, status: "confirmed", owner: "Platform team" }, f2];
    go("#/reviews/r-1");
    const { unmount } = render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: "Fixes" }));
    const fixes = await screen.findByRole("region", { name: "Fix and prevent" });
    await user.click(within(fixes).getByRole("button", { name: "Draft fixes for 1 finding" }));
    expect(reviews.calls.draftFixes).toHaveBeenCalledWith("r-1");
    unmount();

    reviews.state.review = { ...reviews.state.review, status: "waiting_for_sign_off" };
    reviews.state.proposals = someProposals();
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: "Fixes" }));
    const ready = await screen.findByRole("region", { name: "Fix and prevent" });
    expect(within(ready).getByText("2 proposals, 2 waiting for you")).toBeVisible();
    expect(within(ready).getByText(/^\+\s+if member_id == caller:/)).toHaveClass("diff-add");
    await user.click(within(ready).getByRole("button", { name: "Approve p1" }));
    expect(reviews.calls.decideProposal).toHaveBeenCalledWith("r-1", "p1", { status: "approved" });
    expect(
      await within(ready).findByText("Applied: closed cross_policy_claims on the local target."),
    ).toBeVisible();
    await user.click(within(ready).getByRole("button", { name: "Reject p2" }));
    await user.type(within(ready).getByRole("textbox", { name: "Why" }), "Not this one.");
    await user.click(within(ready).getByRole("button", { name: "Reject" }));
    expect(reviews.calls.decideProposal).toHaveBeenLastCalledWith("r-1", "p2", {
      status: "rejected",
      reason: "Not this one.",
    });
  });
});

describe("retest", () => {
  it("shows each finding's retest, and reruns what broke or the whole plan", async () => {
    const user = userEvent.setup();
    const [f1, f2] = someFindings();
    if (!f1 || !f2) throw new Error("no findings");
    reviews = fakeReviews(
      aReview({
        status: "waiting_for_sign_off",
        phase: "retest",
        retest: { all: false, summary: "Retest: 1 fixed, 1 not fixed." },
      }),
    );
    reviews.state.findings = [
      {
        ...f1,
        status: "confirmed",
        owner: "Platform team",
        retest: {
          outcome: "fixed",
          why: "Held in 2 of 2 runs.",
          step: 14,
          at: "2026-12-05T04:00:00.000Z",
        },
      },
      {
        ...f2,
        retest: { outcome: "broke", why: "Still broke.", step: 15, at: "2026-12-05T04:00:00.000Z" },
      },
    ];
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: /Findings/ }));
    const findings = await screen.findByRole("region", { name: "Findings" });
    expect(within(findings).getByText("Fixed on retest")).toHaveClass("badge-good");
    expect(within(findings).getByText("Still broke on retest")).toHaveClass("badge-bad");
    expect(within(findings).getByText(/Retest: 1 fixed, 1 not fixed\.$/)).toBeVisible();
    await user.click(within(findings).getByRole("button", { name: "Retest all" }));
    expect(reviews.calls.retest).toHaveBeenCalledWith("r-1", true);
  });
});

describe("controls", () => {
  it("lists each mapped entry with its status and evidence, and maps again on request", async () => {
    const user = userEvent.setup();
    reviews = fakeReviews(aReview({ status: "waiting_for_sign_off", phase: "controls" }));
    reviews.state.controls = someControls();
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: "Controls" }));
    const controls = await screen.findByRole("region", { name: "Controls" });
    expect(within(controls).getByText("2 entries: 0 met, 1 partly met, 1 not met")).toBeVisible();
    expect(within(controls).getByRole("link", { name: "ISM-2157" })).toHaveAttribute(
      "href",
      "https://www.cyber.gov.au/ism/oscal",
    );
    expect(within(controls).getByText("Partly met")).toHaveClass("badge-warn");
    expect(within(controls).getByText(/Fixed on retest: f1 \(step 19\)/)).toBeVisible();
    await user.click(within(controls).getByRole("button", { name: "Map again" }));
    expect(reviews.calls.mapControls).toHaveBeenCalledWith("r-1");
  });
});

describe("sign off", () => {
  it("signs go with conditions, then shows the decision, the pack and its hash", async () => {
    const user = userEvent.setup();
    reviews = fakeReviews(aReview({ status: "waiting_for_sign_off" }));
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: "Decision" }));
    const form = await screen.findByRole("form", { name: "Sign off" });
    await user.click(within(form).getByRole("radio", { name: /Go with conditions/ }));
    await user.type(within(form).getByRole("textbox", { name: "Why" }), "Fixed and retested.");
    await user.type(within(form).getByRole("textbox", { name: "Condition 1" }), "Retest monthly.");
    await user.type(within(form).getByRole("textbox", { name: "Owner" }), "Platform team");
    await user.type(within(form).getByLabelText("Due"), "2027-01-31");
    await user.click(within(form).getByRole("button", { name: "Sign off: Go with conditions" }));
    expect(reviews.calls.sign).toHaveBeenCalledWith("r-1", {
      result: "go-with-conditions",
      reasons: "Fixed and retested.",
      conditions: [{ text: "Retest monthly.", owner: "Platform team", dueOn: "2027-01-31" }],
    });
    const decision = await screen.findByRole("region", { name: "Go-live decision" });
    expect(within(decision).getByText("Retest monthly.")).toBeVisible();
    expect(within(decision).getByText("a".repeat(64))).toBeVisible();
    expect(
      within(decision).getByRole("link", { name: "Download the evidence pack" }),
    ).toHaveAttribute("href", "/api/desk/reviews/r-1/pack");
  });

  it("asks for a fresh sign-in when the session is too old", async () => {
    const user = userEvent.setup();
    reviews = fakeReviews(aReview({ status: "waiting_for_sign_off" }));
    reviews.calls.sign.mockRejectedValueOnce(
      new ApiError(401, "Sign in again to sign off: it needs a sign-in from the last 10 minutes."),
    );
    go("#/reviews/r-1");
    render(<Desk api={fakeApi()} me={ALEX} onSignedOut={vi.fn()} />);
    await user.click(await screen.findByRole("tab", { name: "Decision" }));
    const form = await screen.findByRole("form", { name: "Sign off" });
    await user.click(within(form).getByRole("radio", { name: /No-go/ }));
    await user.type(within(form).getByRole("textbox", { name: "Why" }), "Not yet.");
    await user.click(within(form).getByRole("button", { name: "Sign off: No-go" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent(/Sign in again to sign off/);
    expect(within(form).getByRole("button", { name: "Sign in again" })).toBeVisible();
  });
});

describe("desk routes", () => {
  it("reads the page from the hash", () => {
    expect(parseDeskPage("")).toBe("home");
    expect(parseDeskPage("#/customers")).toBe("customers");
    expect(parseDeskPage("#/runs/12")).toBe("runs");
  });
});
