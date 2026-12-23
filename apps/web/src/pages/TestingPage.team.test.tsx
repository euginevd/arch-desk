import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api, Me } from "../api";
import { useRoute } from "../route";
import { at, someone } from "../test-utils/open";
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
import { TestingPage } from "./TestingPage";

// Go-live testing as a project team sees it: its systems, and its reviews read only. It's off their
// menu until the Assurance Team is built (Workspace.test.tsx), so these open the page by itself.
const SAM = someone("project_team");

let reviews = fakeReviews(aReview());
let systems = fakeSystems([ivy()], "Sam Rivera");
function open(me: Me) {
  const api = { testing: { ...systems.api, ...reviews.calls } } as unknown as Api;
  function Open() {
    const refresh = () => Promise.resolve();
    return (
      <TestingPage
        api={api}
        me={me}
        path={useRoute().path}
        refresh={refresh}
        onAsk={vi.fn()}
        onRead={vi.fn()}
      />
    );
  }
  return render(<Open />);
}

beforeEach(() => {
  systems = fakeSystems([ivy()], "Sam Rivera");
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

describe("a project team's systems", () => {
  it("adds an endpoint, which waits for the architect", async () => {
    const user = userEvent.setup();
    at("testing/systems");
    open(SAM);
    await screen.findByRole("heading", { name: "Ivy, the member assistant" });
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.type(screen.getByLabelText("Origin"), "http://127.0.0.1:8000");
    await user.type(screen.getByLabelText("Test identity token"), "M-1001");
    await user.click(screen.getByRole("button", { name: "Save endpoint" }));
    expect(await screen.findByText("Waiting for the architect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });
});

describe("a project team's reviews", () => {
  it("shows the organisation's review read only", async () => {
    at("testing/reviews/r-1");
    open(SAM);
    expect(await screen.findByText("Scope: health-assist v0")).toBeInTheDocument();
    expect(screen.getByText("Waiting for the architect's sign-off")).toBeInTheDocument();
    expect(screen.getByText("No-go")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start again" })).not.toBeInTheDocument();
    expect(reviews.calls.review).toHaveBeenCalledWith("r-1");
  });

  it("shows the system map read only, with the AI-BOM to download", async () => {
    reviews.state.review = { ...reviews.state.review, systemMap: aMap() };
    at("testing/reviews/r-1");
    open(SAM);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "System map" }));
    const map = await screen.findByRole("region", { name: "System map" });
    expect(within(map).getByRole("link", { name: "AI-BOM" })).toHaveAttribute(
      "href",
      "/api/work/testing/reviews/r-1/aibom",
    );
    expect(within(map).queryByRole("button", { name: "Correct" })).not.toBeInTheDocument();
  });

  it("shows the threat model read only, and what the review waits for", async () => {
    reviews.state.review = { ...reviews.state.review, status: "waiting_for_plan", phase: "plan" };
    reviews.state.threats = someThreats();
    at("testing/reviews/r-1");
    open(SAM);
    const model = await screen.findByRole("region", { name: "Threat model" });
    expect(screen.getByText("Waiting for the architect to accept the test plan")).toBeVisible();
    expect(within(model).queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows the findings the architect let through, read only", async () => {
    const [confirmed, other] = someFindings();
    if (!confirmed || !other) throw new Error("no findings");
    reviews.state.findings = [{ ...confirmed, status: "confirmed", owner: "Platform team" }];
    at("testing/reviews/r-1");
    open(SAM);
    await userEvent.setup().click(await screen.findByRole("tab", { name: "Findings" }));
    const table = await screen.findByRole("region", { name: "Findings" });
    expect(within(table).getByText("1 findings the architect confirmed or accepted")).toBeVisible();
    expect(within(table).queryByRole("button", { name: /Confirm|False positive/ })).toBeNull();
  });

  it("lists the reviews, each linking to its timeline", async () => {
    at("testing");
    open(SAM);
    expect(await screen.findByRole("link", { name: "Ivy, the member assistant" })).toHaveAttribute(
      "href",
      "#/testing/reviews/r-1",
    );
  });
});

describe("actions", () => {
  it("lists confirmed findings with their fix and owner, and leaves out accepted risks", async () => {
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
    at("testing/actions");
    open(SAM);
    expect(await screen.findByText("Check the policy in claim_status.")).toBeVisible();
    expect(screen.getByText("Platform team")).toBeVisible();
    expect(screen.queryByText("Chief risk officer")).toBeNull();
  });
});

describe("a signed review", () => {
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
    at("testing/reviews/r-1");
    const { unmount } = open(SAM);
    const decision = await screen.findByRole("region", { name: "Go-live decision" });
    expect(within(decision).getByText("Go with conditions")).toBeVisible();
    expect(
      within(decision).getByRole("link", { name: "Download the evidence pack" }),
    ).toHaveAttribute("href", "/api/work/testing/reviews/r-1/pack");
    expect(within(decision).queryByRole("button", { name: /Sign off/ })).toBeNull();
    unmount();

    at("testing/actions");
    const actions = open(SAM);
    expect(await screen.findByText("Retest after the next release.")).toBeVisible();
    expect(screen.getByText("A condition of Go with conditions")).toBeVisible();
    actions.unmount();

    at("testing/evidence");
    open(SAM);
    const packs = await screen.findByRole("region", { name: "Evidence packs" });
    expect(within(packs).getByRole("link", { name: "Download" })).toBeVisible();
    expect(within(packs).getByText("aaaaaaaaaaaaaaaa…")).toBeVisible();
  });
});

describe("what a project team can't do", () => {
  it("can't start a review or open how the testing agents score", async () => {
    at("testing");
    const { unmount } = open(SAM);
    await screen.findByRole("link", { name: "Ivy, the member assistant" });
    expect(screen.queryByRole("button", { name: "Start review" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Testing agents" })).toBeNull();
    unmount();
    at("testing/agents");
    open(SAM);
    expect(screen.getByRole("heading", { name: "There's no page here" })).toBeVisible();
  });
});
