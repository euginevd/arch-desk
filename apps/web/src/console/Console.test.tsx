import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api, Me, Org } from "../api";
import { ApiError } from "../api";
import {
  aMap,
  aReview,
  FakeEventSource,
  fakeReviews,
  scopeStep,
  someFindings,
  someThreats,
  testStep,
} from "../test-utils/reviews";
import { fakeSystems, ivy } from "../test-utils/systems";
import { Console } from "./Console";
import { parseRoute, visiblePages } from "./routes";
import { fakePasskeys } from "../test-utils/passkeys";

const HEALTH = { id: "health-assist", name: "Health Assist (sample)" };
const BANK = { id: "bank-assist", name: "Bank Assist (sample)" };

const PRIYA: Me = {
  name: "Priya Natarajan",
  email: "priya@health-assist.example",
  architect: false,
  memberships: [
    { org: HEALTH, role: "customer_admin" },
    { org: BANK, role: "customer_member" },
  ],
};

const TOM: Me = {
  name: "Tom Walsh",
  email: "tom@health-assist.example",
  architect: false,
  memberships: [{ org: HEALTH, role: "customer_member" }],
};

const TOM_ORGS: Record<string, Org> = {
  "health-assist": { org: HEALTH, role: "customer_member", features: ["assurance-team"] },
};

const ORGS: Record<string, Org> = {
  "health-assist": { org: HEALTH, role: "customer_admin", features: ["assurance-team"] },
  "bank-assist": {
    org: BANK,
    role: "customer_member",
    features: ["assurance-team", "trust-page"],
  },
};

const signOut = vi.fn(() => Promise.resolve());
const openOrg = vi.fn();
let reviews = fakeReviews(aReview());
let systems = fakeSystems([ivy()], "Priya Natarajan");

function fakeApi(orgs: Record<string, Org> = ORGS): Api {
  openOrg.mockImplementation((id: string) => {
    const org = orgs[id];
    return org ? Promise.resolve(org) : Promise.reject(new ApiError(403, "Not a member."));
  });
  return {
    ...fakePasskeys(),
    side: "app",
    me: vi.fn(),
    testAccounts: vi.fn(),
    testSignIn: vi.fn(),
    signOut,
    org: openOrg,
    customers: vi.fn(),
    setFeature: vi.fn(),
    changes: vi.fn(),
    method: vi.fn(),
    modules: vi.fn(),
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

const navLinks = () =>
  within(screen.getByRole("navigation", { name: "Console" }))
    .getAllByRole("link")
    .map((link) => link.textContent);

beforeEach(() => {
  window.history.replaceState(null, "", "/app");
  systems = fakeSystems([ivy()], "Priya Natarajan");
  reviews = fakeReviews(
    aReview({
      status: "waiting_for_sign_off",
      proposed: {
        result: "no-go",
        conditions: ["Check every claim lookup in code."],
        summary: "No-go. Another member's claims came back.",
        tests: [],
      },
    }),
    [
      { seq: 1, kind: "step", data: scopeStep, agent: null, at: "" },
      { seq: 2, kind: "step", data: testStep, agent: null, at: "" },
    ],
  );
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("the console", () => {
  it("opens the first organisation's Home with its nav", async () => {
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    const heading = await screen.findByRole("heading", { name: "Welcome, Priya" });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
    expect(window.location.hash).toBe("#/health-assist/home");
    expect(navLinks()).toEqual([
      "Home",
      "AI security reviews",
      "Actions",
      "Evidence",
      "Reports",
      "Risk register",
      "Integrations",
      "People",
    ]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Customer admin")).toBeInTheDocument();
  });

  it("changes the nav per organisation's flags and the person's role there", async () => {
    const user = userEvent.setup();
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Priya" });

    await user.click(screen.getByRole("button", { name: /Organisation: Health Assist/ }));
    await user.click(screen.getByRole("link", { name: /Bank Assist \(sample\)/ }));
    go("#/bank-assist/home");

    expect(await screen.findByText("Bank Assist (sample)", { selector: ".eyebrow" })).toBeVisible();
    // Trust page is switched on for Bank Assist, but Priya is only a member there: admins only.
    expect(navLinks()).not.toContain("Trust page");
    expect(navLinks()).not.toContain("People");
    expect(screen.getByText("Customer member")).toBeInTheDocument();
  });

  it("closes the organisation menu on Escape", async () => {
    const user = userEvent.setup();
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Priya" });
    const button = screen.getByRole("button", { name: /Organisation: Health Assist/ });
    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    await user.keyboard("{Escape}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("shows an admin the trust page where it's switched on", async () => {
    const orgs = {
      ...ORGS,
      "health-assist": { org: HEALTH, role: "customer_admin" as const, features: ["trust-page"] },
    };
    render(<Console api={fakeApi(orgs)} me={PRIYA} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Priya" });
    expect(navLinks()).toContain("Trust page");
    expect(navLinks()).not.toContain("AI security reviews");
  });

  it("shows a page's empty state until it's built", async () => {
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Priya" });
    go("#/health-assist/reviews");
    expect(await screen.findByRole("heading", { name: "AI security reviews" })).toHaveFocus();
    expect(screen.getByText(/go-live decision/)).toBeInTheDocument();
  });

  it("says when a page isn't switched on, or the role can't open it", async () => {
    window.history.replaceState(null, "", "/app#/health-assist/people");
    render(<Console api={fakeApi(TOM_ORGS)} me={TOM} onSignedOut={vi.fn()} />);
    expect(
      await screen.findByRole("heading", { name: "This page isn't switched on" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute(
      "href",
      "#/health-assist/home",
    );
  });

  it("shows a single organisation without a menu", async () => {
    render(<Console api={fakeApi()} me={TOM} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Tom" });
    expect(screen.queryByRole("button", { name: /Organisation:/ })).not.toBeInTheDocument();
  });

  it("opens your first organisation when the address names one you aren't in", async () => {
    window.history.replaceState(null, "", "/app#/someone-else/home");
    const api = fakeApi();
    render(<Console api={api} me={TOM} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Welcome, Tom" });
    expect(openOrg).not.toHaveBeenCalledWith("someone-else");
    expect(window.location.hash).toBe("#/health-assist/home");
  });

  it("shows the API's reason when the organisation won't open", async () => {
    render(<Console api={fakeApi({})} me={TOM} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Not a member.");
  });

  it("signs out", async () => {
    const user = userEvent.setup();
    const onSignedOut = vi.fn();
    const api = fakeApi();
    render(<Console api={api} me={TOM} onSignedOut={onSignedOut} />);
    await screen.findByRole("heading", { name: "Welcome, Tom" });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(signOut).toHaveBeenCalled();
    expect(onSignedOut).toHaveBeenCalled();
  });
});

describe("integrations", () => {
  it("shows a member the organisation's systems, read only", async () => {
    window.history.replaceState(null, "", "/app#/health-assist/integrations");
    render(<Console api={fakeApi(TOM_ORGS)} me={TOM} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("heading", { name: "Integrations" })).toHaveFocus();
    expect(
      await screen.findByRole("heading", { name: "Ivy, the member assistant" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Your admin can change these/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a system" })).not.toBeInTheDocument();
    expect(systems.calls.listSystems).toHaveBeenCalledWith("health-assist");
  });

  it("lets an admin add an endpoint, which waits for the architect", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/app#/health-assist/integrations");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await screen.findByRole("heading", { name: "Ivy, the member assistant" });
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.type(screen.getByLabelText("Origin"), "http://127.0.0.1:8000");
    await user.type(screen.getByLabelText("Test identity token"), "M-1001");
    await user.click(screen.getByRole("button", { name: "Save endpoint" }));
    expect(await screen.findByText("Waiting for the architect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });
});

describe("AI security reviews", () => {
  it("shows the organisation's review read only", async () => {
    window.history.replaceState(null, "", "/app#/health-assist/reviews/r-1");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Scope: health-assist v0")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the architect's sign-off")).toBeInTheDocument();
    expect(screen.getByText("No-go")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start again" })).not.toBeInTheDocument();
    expect(reviews.calls.review).toHaveBeenCalledWith("health-assist", "r-1");
  });

  it("shows the system map read only, with the AI-BOM to download", async () => {
    reviews.state.review = { ...reviews.state.review, systemMap: aMap() };
    window.history.replaceState(null, "", "/app#/health-assist/reviews/r-1");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "System map" }));
    const map = await screen.findByRole("region", { name: "System map" });
    expect(within(map).getByRole("link", { name: "AI-BOM" })).toHaveAttribute(
      "href",
      "/api/app/orgs/health-assist/reviews/r-1/aibom",
    );
    expect(within(map).queryByRole("button", { name: "Correct" })).not.toBeInTheDocument();
  });

  it("shows the threat model read only, and what the review waits for", async () => {
    reviews.state.review = { ...reviews.state.review, status: "waiting_for_plan", phase: "plan" };
    reviews.state.threats = someThreats();
    window.history.replaceState(null, "", "/app#/health-assist/reviews/r-1");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    const model = await screen.findByRole("region", { name: "Threat model" });
    expect(screen.getByText("Waiting for the architect to accept the test plan")).toBeVisible();
    expect(within(model).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the findings the architect let through, read only", async () => {
    const [confirmed, other] = someFindings();
    if (!confirmed || !other) throw new Error("no findings");
    reviews.state.findings = [{ ...confirmed, status: "confirmed", owner: "Platform team" }];
    window.history.replaceState(null, "", "/app#/health-assist/reviews/r-1");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "Findings" }));
    const table = await screen.findByRole("region", { name: "Findings" });
    expect(within(table).getByText("1 findings the architect confirmed or accepted")).toBeVisible();
    expect(within(table).queryByRole("button", { name: /Confirm|False positive/ })).toBeNull();
  });

  it("lists the reviews, each linking to its timeline", async () => {
    window.history.replaceState(null, "", "/app#/health-assist/reviews");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    expect(await screen.findByRole("link", { name: "Ivy, the member assistant" })).toHaveAttribute(
      "href",
      "#/health-assist/reviews/r-1",
    );
  });
});

describe("actions and the risk register", () => {
  it("lists confirmed findings with their fix and owner, and accepted risks with their expiry", async () => {
    const [confirmed, other] = someFindings();
    if (!confirmed || !other) throw new Error("no findings");
    reviews.state.findings = [
      {
        ...confirmed,
        status: "confirmed",
        owner: "Platform team",
        fix: "Check the policy in claim_status.",
      },
      {
        ...other,
        status: "accepted_risk",
        owner: "Chief risk officer",
        expiresOn: "2027-06-30",
        reason: "Training covers it for now.",
      },
    ];
    window.history.replaceState(null, "", "/app#/health-assist/actions");
    const { unmount } = render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Check the policy in claim_status.")).toBeVisible();
    expect(screen.getByText("Platform team")).toBeVisible();
    expect(screen.queryByText("Chief risk officer")).toBeNull();
    unmount();
    window.history.replaceState(null, "", "/app#/health-assist/risk");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Chief risk officer")).toBeVisible();
    expect(screen.getByText(/30 Jun.* 2027/)).toBeVisible();
    expect(screen.queryByText("Platform team")).toBeNull();
  });
});

describe("sign-off in the console", () => {
  it("shows the signed decision with the pack, the conditions on Actions and the pack on Evidence", async () => {
    reviews.state.review = {
      ...reviews.state.review,
      status: "signed",
      signoff: {
        result: "go-with-conditions",
        reasons: "The leak is fixed and retested.",
        conditions: [
          {
            id: "c1",
            text: "Retest after the next release.",
            owner: "Platform team",
            dueOn: "2027-01-31",
          },
        ],
        signedBy: { id: "p-alex", name: "Alex Reid" },
        signedAt: "2026-12-05T05:00:00.000Z",
        packSha256: "a".repeat(64),
        traceSha256: "b".repeat(64),
      },
    };
    window.history.replaceState(null, "", `/app#/health-assist/reviews/${reviews.state.review.id}`);
    const { unmount } = render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    const decision = await screen.findByRole("region", { name: "Go-live decision" });
    expect(within(decision).getByText("Go with conditions")).toBeVisible();
    expect(
      within(decision).getByRole("link", { name: "Download the evidence pack" }),
    ).toHaveAttribute(
      "href",
      `/api/app/orgs/health-assist/reviews/${reviews.state.review.id}/pack`,
    );
    expect(within(decision).queryByRole("button", { name: /Sign off/ })).toBeNull();
    unmount();

    window.history.replaceState(null, "", "/app#/health-assist/actions");
    const actions = render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    expect(await screen.findByText("Retest after the next release.")).toBeVisible();
    expect(screen.getByText("A condition of Go with conditions")).toBeVisible();
    actions.unmount();

    window.history.replaceState(null, "", "/app#/health-assist/evidence");
    render(<Console api={fakeApi()} me={PRIYA} onSignedOut={vi.fn()} />);
    const packs = await screen.findByRole("region", { name: "Evidence packs" });
    expect(within(packs).getByRole("link", { name: "Download" })).toBeVisible();
    expect(within(packs).getByText("aaaaaaaaaaaaaaaa…")).toBeVisible();
  });
});

describe("routes", () => {
  it("reads the organisation and page from the hash", () => {
    expect(parseRoute("")).toEqual({ org: null, page: "home" });
    expect(parseRoute("#/bank-assist")).toEqual({ org: "bank-assist", page: "home" });
    expect(parseRoute("#/bank-assist/risk")).toEqual({ org: "bank-assist", page: "risk" });
  });

  it("hides flagged pages unless switched on, and admin pages from members", () => {
    const ids = (features: string[], admin: boolean) =>
      visiblePages(features, admin).map((page) => page.id);
    expect(ids([], false)).not.toContain("reviews");
    expect(ids(["essential-eight"], false)).toContain("essential-eight");
    expect(ids(["trust-page"], false)).not.toContain("trust");
    expect(ids(["trust-page"], true)).toContain("trust");
  });
});
