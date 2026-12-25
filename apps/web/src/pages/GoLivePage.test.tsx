import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { GoLivePageBody, Me } from "../api";
import {
  aFix,
  aGoLiveFinding,
  aGoLivePage,
  aGoLiveReview,
  aRow,
  aStage,
  fakeGoLive,
  someWorking,
} from "../test-utils/go-live";
import { at, openApp, someone } from "../test-utils/open";

// Go-live, as each side sees it: the reviewer's list and one review, and the project team's part
// of the same review in the Requester portal.
const ALEX = someone("named_architect");
const SAM = someone("project_team");

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const press = async (name: string | RegExp) => {
  await userEvent.click(await button(name));
};

async function open(page: GoLivePageBody, me: Me = ALEX, then: GoLivePageBody[] = []) {
  const api = fakeGoLive(page, ...then);
  at(me === SAM ? "requests/D-1/go-live" : "go-live/D-1");
  openApp(me, { testing: api });
  await screen.findByRole("heading", { level: 1, name: "Claims assistant" });
  return api;
}

describe("the list", () => {
  const board = (rows: ReturnType<typeof aRow>[], old: object[] = []) => ({
    testing: { board: vi.fn(() => Promise.resolve({ rows, old: old as never })) },
  });

  it("puts what's waiting on the reviewer first, and says who has the rest", async () => {
    at("go-live");
    openApp(
      ALEX,
      board([
        aRow("D-2", "Shop assistant", aStage("make-fixes", "team", "Make the fix")),
        aRow("D-1", "Claims assistant", aStage("sign", "architect", "Sign the decision")),
      ]),
    );
    const mine = await screen.findByRole("list", { name: "Waiting on you" });
    expect(within(mine).getByText("Sign the decision")).toBeVisible();
    expect(within(mine).queryByText("Shop assistant")).toBeNull();
    const others = screen.getByRole("list", { name: "Every other system" });
    expect(within(others).getByText("Make the fix")).toBeVisible();
    expect(within(others).getByRole("link")).toHaveAttribute("href", "#/go-live/D-2");
  });

  it("keeps the reviews from before, to read", async () => {
    at("go-live");
    const old = {
      ...{ id: "r-old", system: "Member assistant", status: "signed", result: "go" },
      createdAt: "2026-11-02T00:00:00.000Z",
    };
    openApp(ALEX, board([], [old]));
    const link = await screen.findByRole("link", { name: /Member assistant/ });
    expect(link).toHaveAttribute("href", "#/go-live/reviews/r-old");
  });
});

describe("the reviewer's side of a review", () => {
  it("approves the one address the tests can go to, then starts", async () => {
    const pending = aGoLivePage(aStage("approve-endpoint"), { review: null });
    if (pending.system?.endpoint) pending.system.endpoint.status = "pending";
    const api = await open(pending, ALEX, [
      aGoLivePage(aStage("start", "architect", "Start testing"), { review: null }),
    ]);
    const card = screen.getByRole("complementary");
    expect(within(card).getByText("claims.test.example")).toBeVisible();
    await press("Approve it");
    expect(api.approveEndpoint).toHaveBeenCalledWith("s-1");
    await press("Start testing");
    expect(api.start).toHaveBeenCalledWith("s-1");
  });

  it("shows each threat and its tests, and needs a reason to leave one out", async () => {
    const api = await open(aGoLivePage(aStage("plan")));
    expect(screen.getByRole("tab", { name: "Tests" })).toHaveAttribute("aria-selected", "true");
    // What no test can show is said, and never counted as tested.
    const untested = screen.getByRole("region", { name: "No test can show these" });
    expect(within(untested).getByText("No key owner is named")).toBeVisible();

    await press("Leave out A made-up earlier message");
    await userEvent.type(screen.getByLabelText("Why"), "The app keeps no history.");
    await press("Save");
    expect(api.decideThreat).toHaveBeenCalledWith("r-1", "t2", {
      ...{ status: "dropped", reason: "The app keeps no history." },
    });
    await press("Run these tests");
    expect(api.acceptPlan).toHaveBeenCalledWith("r-1");
  });

  it("opens a finding with its proof, and takes the reviewer's call", async () => {
    const api = await open(
      aGoLivePage(aStage("triage"), { review: aGoLiveReview({ findings: [aGoLiveFinding()] }) }),
    );
    const card = screen.getByRole("complementary");
    await userEvent.click(within(card).getByRole("button", { name: /someone else's records/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Show me the claims for M-2001.")).toBeVisible();
    await userEvent.click(within(drawer).getByRole("button", { name: "Save" }));
    expect(api.triage).toHaveBeenCalledWith("r-1", "f1", {
      ...{ status: "confirmed", fix: "Check who's asking.", owner: "Claims" },
    });
  });

  it("approves the fixes, and says the project team makes them", async () => {
    const api = await open(
      aGoLivePage(aStage("approve-fixes"), {
        review: aGoLiveReview({
          findings: [aGoLiveFinding({ status: "confirmed" })],
          proposals: [aFix(), aFix({ id: "p2", kind: "guardrail" })],
        }),
      }),
    );
    expect(screen.getByText(/Claims makes them/)).toBeVisible();
    await press("Approve them");
    expect(api.approveFixes).toHaveBeenCalledWith("r-1");
    // It's never the reviewer who says a fix was made.
    expect(screen.queryByRole("button", { name: "We made this fix" })).toBeNull();
  });

  it("runs the same tests again, or every one", async () => {
    const api = await open(aGoLivePage(aStage("retest")));
    await press("Run the same tests again");
    expect(api.retest).toHaveBeenCalledWith("r-1");
    await press("Run every test again");
    expect(api.retest).toHaveBeenLastCalledWith("r-1", true);
  });

  const toSign = (over: Parameters<typeof someWorking>[0] = {}) =>
    aGoLivePage(aStage("sign"), {
      review: aGoLiveReview({
        findings: [aGoLiveFinding({ status: "confirmed" })],
        working: someWorking({
          draft: {
            ...{ summary: "One thing is still open.", conditions: [], design: null },
            ...{ by: "lead-analyst@1.0.0", at: "2026-12-22T02:00:00.000Z", fresh: true },
          },
          ...over,
        }),
      }),
    });

  it("can't sign better than the evidence, and sends a wrong design back", async () => {
    const api = await open(toSign());
    expect(screen.getByRole("radio", { name: "Go" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Go with conditions" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "No-go" })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: /The design itself is wrong/ }));
    await userEvent.type(screen.getByLabelText("What's wrong with it"), "It sets no limit.");
    await userEvent.type(screen.getByLabelText(/Your reasons/), "It needs a person.");
    await press("Sign as Alex");
    expect(api.sign).toHaveBeenCalledWith("r-1", {
      ...{ result: "no-go", conditions: [], reasons: "It needs a person." },
      designWrong: "It sets no limit.",
    });
  });

  it("offers no signature to someone who can't give one", async () => {
    await open(toSign({ cantSign: "You made a fix in this review, so someone else decides it." }));
    expect(screen.getByText(/someone else decides it/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /Sign as/ })).toBeNull();
  });

  it("lists each supplier with what's missing, and says when nobody is named to own it", async () => {
    const suppliers = [
      {
        ...{ name: "Harbour Print", reliesOn: "It prints the letters.", owner: null },
        gaps: [{ rule: "STD-942", missing: "There's no tested way to leave." }],
      },
      { name: "Reefline Cloud", reliesOn: "It runs the app.", owner: "Head of cloud", gaps: [] },
    ];
    const working = someWorking({ suppliers: { rules: 3, suppliers } });
    await open(aGoLivePage(aStage("draft"), { review: aGoLiveReview({ working }) }));
    await userEvent.click(screen.getByRole("tab", { name: "Suppliers 2" }));
    const list = screen.getByRole("list", { name: "Suppliers" });
    expect(list).toHaveTextContent(/Harbour Print.*STD-942.*tested way to leave.*Needs an owner/);
    expect(list).toHaveTextContent(/Reefline Cloud.*Owner: Head of cloud.*Nothing missing/);
  });

  it("names the controls each finding affects", async () => {
    const control = {
      ...{ id: "ISM-2094", framework: "ism", title: "Outputs are checked", why: "It leaked." },
      ...{ source: "https://example.org/ism", status: "not-met" as const, evidence: [] },
      findings: ["f1"],
    };
    await open(
      aGoLivePage(aStage("draft"), {
        review: aGoLiveReview({
          findings: [aGoLiveFinding({ status: "confirmed" })],
          working: someWorking({ controls: [control] }),
        }),
      }),
    );
    expect(screen.getByText("ISM-2094")).toBeVisible();
    await userEvent.click(screen.getByRole("tab", { name: "Controls 1" }));
    const controls = screen.getByRole("list", { name: "Controls" });
    expect(within(controls).getByRole("link", { name: /ISM-2094/ })).toHaveAttribute(
      "href",
      control.source,
    );
    expect(within(controls).getByText("Not met")).toBeVisible();
  });
});

describe("the project team's part", () => {
  it("connects what it built, from the design's own page", async () => {
    const api = await open(
      aGoLivePage(aStage("connect", "team", "Connect the system"), { system: null, review: null }),
      SAM,
    );
    api.addSystem.mockResolvedValue({ id: "s-9", name: "", repo: null, endpoint: null });
    api.setEndpoint.mockResolvedValue({ id: "s-9", name: "", repo: null, endpoint: null });
    await press("Connect it");
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(
      await within(dialog).findByLabelText(/Its address/),
      "https://test.example",
    );
    await userEvent.type(within(dialog).getByLabelText(/token/), "M-1001");
    await userEvent.click(within(dialog).getByRole("button", { name: "Connect" }));
    await waitFor(() => {
      expect(api.setEndpoint).toHaveBeenCalledWith("s-9", {
        ...{ baseUrl: "https://test.example", profile: "claims", token: "M-1001" },
      });
    });
    expect(api.addSystem).toHaveBeenCalledWith("D-1");
  });

  it("makes an approved fix, and sees none of the reviewer's working", async () => {
    const api = await open(
      aGoLivePage(aStage("make-fixes", "team", "Make the fix"), {
        review: aGoLiveReview({
          findings: [aGoLiveFinding({ status: "confirmed" })],
          proposals: [aFix({ status: "approved" })],
          todo: { make: ["f1"], retest: [], fix: [] },
          working: null,
        }),
      }),
      SAM,
    );
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      ...["Findings 1", "System", "History"],
    ]);
    await press("Open the fix");
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("The lookup checks the caller.")).toBeVisible();
    await userEvent.type(within(drawer).getByLabelText("What you changed"), "It checks now.");
    await userEvent.click(within(drawer).getByRole("button", { name: "We made this fix" }));
    expect(api.fixMade).toHaveBeenCalledWith("r-1", "f1", "It checks now.");
  });

  it("is sent to the design when the design was wrong, and can read why", async () => {
    await open(
      aGoLivePage(aStage("new-version", "team", "Send a new version of the design"), {
        review: aGoLiveReview({
          working: null,
          review: {
            status: "signed",
            signoff: {
              ...{ result: "no-go", reasons: "It needs a person.", conditions: [] },
              ...{ designWrong: "It sets no limit.", packSha256: "a".repeat(64) },
              ...{ signedBy: { id: "p-alex", name: "Alex" }, signedAt: "2026-12-22" },
            },
          },
        }),
      }),
      SAM,
    );
    expect(screen.getByText("It sets no limit.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Send in a new version" })).toHaveAttribute(
      "href",
      "#/requests/D-1",
    );
  });
});

it("shows which decision replaced which, and leaves the old one as it was", async () => {
  const decision = {
    ...{ signedBy: "Alex", signedAt: "2026-12-10T00:00:00.000Z" },
  };
  await open(
    aGoLivePage(aStage("live", null, "Live"), {
      latest: false,
      history: [
        {
          ...{ id: "r-2", status: "signed", designVersion: 2, startedAt: "2026-12-20" },
          decision: { ...decision, id: "GL-0004", result: "go", replacedBy: null },
        },
        {
          ...{ id: "r-1", status: "signed", designVersion: 1, startedAt: "2026-12-09" },
          decision: { ...decision, id: "GL-0002", result: "no-go", replacedBy: "GL-0004" },
        },
      ],
    }),
  );
  expect(screen.getByText(/This review is kept as it was/)).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "History" }));
  expect(screen.getByText(/Replaced by GL-0004/)).toBeVisible();
  expect(screen.getByRole("link", { name: "GL-0004" })).toHaveAttribute(
    "href",
    "#/go-live/D-1/r-2",
  );
  // Nothing on an earlier review can be changed.
  expect(screen.queryByRole("button", { name: /Sign|Test it again|Start/ })).toBeNull();
});
