import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiError, type ApprovalStep, type Me, type WorkRequest } from "../api";
import { address, at, openApp, someone } from "../test-utils/open";
import {
  aCase,
  aCasePage,
  aFullPage,
  ANSWERS,
  aRequest,
  aTrail,
  fakeRequests,
} from "../test-utils/requests";

// One request, from the idea to its benefits, as each person who has it sees it.
const MAEVE = someone("requester");
const RUTH = someone("sponsor");
const BRIDGET = someone("analyst");
const PETRA = someone("project_manager");
const SAM = someone("project_team");
const RAVI = someone("delivery_lead");
const ALEX = someone("named_architect");

const press = async (name: string | RegExp) => {
  await userEvent.click(await screen.findByRole("button", { name }));
};
async function open(me: Me, request: WorkRequest, ...then: WorkRequest[]) {
  const api = fakeRequests(request, ...then);
  at("early-checks/R-1");
  openApp(me, { requests: api });
  await screen.findByRole("heading", { level: 1, name: "Addresses" });
  return api;
}

describe("whoever raises it", () => {
  const mine = (over: Partial<WorkRequest> = {}) => aRequest({ own: true, ...over });

  it("starts from their own words, from the list", async () => {
    const api = fakeRequests(mine());
    api.list.mockResolvedValue([]);
    at("early-checks");
    openApp(MAEVE, { requests: api });
    await press("Try an example");
    const box = screen.getByRole("textbox", { name: "What would you like to change?" });
    await userEvent.clear(box);
    await userEvent.type(box, "Orders get lost{Enter}");
    expect(api.start).toHaveBeenCalledWith("Orders get lost");
    await screen.findByRole("heading", { level: 1, name: "Addresses" });
  });

  it("picks each answer when the desk can't talk it through", async () => {
    const api = await open(
      MAEVE,
      mine({ talks: false }),
      mine({ talks: false, answers: { cost: "under-50k" } }),
    );
    expect(screen.getByText(/^3 questions left/)).toBeVisible();
    await press("Under $50,000");
    expect(api.answer).toHaveBeenCalledWith("R-1", { cost: "under-50k" });
    expect(await screen.findByText(/^2 questions left/)).toBeVisible();
  });

  it("offers answers to what the desk just asked, and says what's still to do", async () => {
    const turn = { id: "t1", said: "Hello", reply: "Who relies on it?", status: "done" as const };
    const talk = [{ ...turn, asks: "reliedOnBy", problem: null }];
    const answers = { data: "personal" };
    const api = await open(MAEVE, mine({ talk, answers }), mine({ talk, answers: ANSWERS }));
    expect(screen.getByText("2 questions left, then pick your sponsor and send it")).toBeVisible();
    expect(screen.getAllByText("Still to answer")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Send it to your sponsor" })).toBeNull();
    await press("Customers");
    expect(api.answer).toHaveBeenCalledWith("R-1", { reliedOnBy: "customers" });
    expect(await screen.findByText(/^That's every question/)).toBeVisible();
    expect(screen.queryByText("Still to answer")).toBeNull();
    expect(screen.getByRole("button", { name: "Send it to your sponsor" })).toBeVisible();
  });

  it("leaves a question about time to be typed, and waits while the desk reads", async () => {
    const turn = { id: "t1", said: "Hello", problem: null };
    await open(
      MAEVE,
      mine({ talk: [{ ...turn, reply: "How often?", status: "done", asks: "worth" }] }),
    );
    expect(screen.queryByRole("group", { name: /cost/ })).toBeNull();
    expect(screen.getByPlaceholderText("Type your answer")).toBeVisible();
  });

  it("talks it through with the desk, and keeps what they typed when it isn't sent", async () => {
    const turn = { id: "t1", said: "Hello", reply: "Who relies on it?", status: "done" as const };
    const api = await open(MAEVE, mine({ talk: [{ ...turn, asks: "reliedOnBy", problem: null }] }));
    expect(screen.getByText("Who relies on it?")).toBeVisible();
    api.say = () => Promise.reject(new ApiError(409, "The desk is busy."));
    const box = screen.getByRole("textbox", { name: "Your answer" });
    await userEvent.type(box, "Every day{Enter}");
    expect(await screen.findByText("The desk is busy.")).toBeVisible();
    expect(box).toHaveValue("Every day");
  });

  it("sees what the check found, and joins, reuses or sends it", async () => {
    const whole = mine({
      ...{ answers: ANSWERS, page: aFullPage, size: "medium", facts: ["Three systems."] },
      costs: {
        ...{ times: 200, per: "day", minutes: 10, hourly: 50, hoursAYear: 8333 },
        ...{ people: 4.9, dollarsAYear: 416_650 },
      },
    });
    const api = await open(MAEVE, whole);
    expect(screen.getByText(/About \$416,650 a year/)).toBeVisible();
    expect(screen.getByText("Three systems.")).toBeVisible();
    // The rules are for others to work through, so they're folded until it's sent.
    expect(screen.getByText(/1 more used the same words, but doesn't/)).not.toBeVisible();
    await userEvent.click(screen.getByText(/likely to apply$/));
    expect(screen.getByText(/1 more used the same words, but doesn't/)).toBeVisible();
    expect(screen.getByText("A full design review.")).toBeVisible();
    await press("Join this one");
    expect(api.join).toHaveBeenCalledWith("R-1", "R-9");
    await press("Use what we have");
    expect(api.reuse).toHaveBeenCalledWith("R-1");
    expect(screen.getByRole("button", { name: "Send it to your sponsor" })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("Your sponsor"), "Tess");
    await press("Send it to your sponsor");
    expect(api.send).toHaveBeenCalledWith("R-1", "p-tess");
  });

  it("is asked once more before they take it back", async () => {
    const api = await open(MAEVE, mine({ status: "sent", sponsor: "Ruth", trail: aTrail(1) }));
    expect(screen.getByText(/Ruth has it. Anything they ask/)).toBeVisible();
    await press("Take this request back");
    await press("Keep it");
    expect(api.withdraw).not.toHaveBeenCalled();
    await press("Take this request back");
    await press("Yes, take it back");
    expect(api.withdraw).toHaveBeenCalledWith("R-1");
  });

  it("answers what their sponsor asked", async () => {
    const note = { id: "n1", by: "Ruth", own: false, at: "2026-12-02T00:00:00.000Z" };
    const api = await open(
      MAEVE,
      mine({
        ...{ status: "sent", sponsor: "Ruth", asks: "you", trail: aTrail(1) },
        notes: [{ ...note, words: "Which teams?", onCase: false }],
      }),
    );
    expect(screen.getByText(/Ruth asked you something/)).toBeVisible();
    expect(screen.getByText("Now with you: answer Ruth.")).toBeVisible();
    await userEvent.type(screen.getByRole("textbox", { name: "Message Ruth" }), "Claims{Enter}");
    expect(api.note).toHaveBeenCalledWith("R-1", "Claims");
  });

  it.each([
    [{ status: "reused" }, /Closed, to use what's already there/],
    [{ status: "withdrawn" }, /You took this back/],
    [{ status: "joined", joinedTo: "R-9" }, /The answer shows there/],
    [
      { status: "decided", result: "not-now", sponsor: "Ruth", decided: "Next year." },
      /Next year\./,
    ],
  ] as const)("is told how it ended: %o", async (over, says) => {
    const decided = "decided" in over ? { at: "2026-12-03", reasons: over.decided } : null;
    await open(MAEVE, mine({ ...over, decided }));
    expect(screen.getByText(says)).toBeVisible();
  });

  it("is told who's writing the business case", async () => {
    const now = mine({
      ...{ status: "decided", result: "go-ahead", sponsor: "Ruth", case: aCase() },
      ...{ decided: { at: "2026-12-03", reasons: "Worth it." }, trail: aTrail(2) },
    });
    await open(MAEVE, now);
    expect(screen.getByText(/Bridget is writing the business case/)).toBeVisible();
    expect(screen.getByText(/^Now with Bridget: write the business case/)).toBeVisible();
  });
});

describe("its sponsor", () => {
  const sent = (over: Partial<WorkRequest> = {}) =>
    aRequest({
      ...{ status: "sent", sponsor: "Ruth", backs: true, waits: true, trail: aTrail(1) },
      ...{ answers: ANSWERS, page: aFullPage, joined: ["Omar"] },
      ...over,
    });

  it("reads what matters, asks, then decides with a reason", async () => {
    const api = await open(
      RUTH,
      sent({ advice: { suggests: "go-ahead", why: "It pays.", ask: "How many staff?" } }),
    );
    expect(screen.getByText(/It touches people's details\./)).toBeVisible();
    expect(screen.getByText(/The desk suggests: go ahead\./)).toBeVisible();
    await press("Use the suggested question");
    await press("Send");
    expect(api.note).toHaveBeenCalledWith("R-1", "How many staff?");

    const decide = screen.getByRole("button", { name: "Decide as Ruth" });
    expect(decide).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /Go ahead/ }));
    expect(decide).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Your reason"), "Worth it.");
    await userEvent.click(decide);
    expect(api.decide).toHaveBeenCalledWith("R-1", { result: "go-ahead", reasons: "Worth it." });
  });

  it("isn't told a guess is a price, and needn't wait for the desk", async () => {
    await open(
      RUTH,
      sent({
        ...{ kind: "retire", advising: true, page: aRequest().page },
        answers: { ...ANSWERS, cost: "unknown" },
      }),
    );
    expect(screen.getByText("Not known yet")).toBeVisible();
    expect(screen.getByText(/It holds people's details\./)).toBeVisible();
    expect(screen.getByText(/You don't have to wait/)).toBeVisible();
    expect(screen.getByText(/nobody has asked before/)).toBeVisible();
  });

  it("sees their answer once it's given", async () => {
    await open(
      RUTH,
      sent({
        ...{ status: "decided", result: "not-now", waits: false },
        decided: { at: "2026-12-03", reasons: "Next year." },
      }),
    );
    expect(screen.getByText("Next year.", { exact: false })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Decide as Ruth" })).toBeNull();
  });
});

describe("the business case", () => {
  const backed = (over: Partial<WorkRequest> = {}) =>
    aRequest({
      ...{ status: "decided", result: "go-ahead", sponsor: "Ruth", trail: aTrail(2) },
      ...{ decided: { at: "2026-12-03", reasons: "Worth it." }, answers: ANSWERS },
      ...{ casePage: aCasePage, case: aCase(), page: aFullPage },
      ...over,
    });

  it("is picked up by an analyst", async () => {
    const api = await open(BRIDGET, backed({ case: aCase({ writer: null, takes: true }) }));
    await press("Pick it up");
    expect(api.takeCase).toHaveBeenCalledWith("R-1");
  });

  it("saves as its writer types, and goes to the sponsor when nothing is missing", async () => {
    const api = await open(BRIDGET, backed({ case: aCase({ writes: true }), waits: true }));
    const once = screen.getByRole("textbox", { name: "Buy a tool: to set up, in dollars" });
    await userEvent.clear(once);
    await userEvent.type(once, "lots");
    expect(once).toBeInvalid();
    await userEvent.clear(once);
    await userEvent.type(once, "22k");
    await userEvent.tab();
    expect(once).toHaveValue("22,000");
    await press("Done: How many staff do this?");
    await press("Add an option");
    await userEvent.type(screen.getAllByLabelText("Name").at(-1) as HTMLElement, "Build it");
    await userEvent.selectOptions(screen.getAllByLabelText("Kind").at(-1) as HTMLElement, "Build");
    await userEvent.type(screen.getAllByLabelText("What it is").at(-1) as HTMLElement, "Ours.");
    await userEvent.type(
      screen.getAllByLabelText("What could go wrong").at(-1) as HTMLElement,
      "Slow.",
    );
    await userEvent.click(screen.getByRole("radio", { name: /Build it/ }));
    await waitFor(
      () => {
        expect(api.saveCase).toHaveBeenLastCalledWith(
          "R-1",
          expect.objectContaining({
            ...{ pick: 2, gaps: [] },
            options: [
              aCasePage.options[0],
              { ...aCasePage.options[1], once: 22_000 },
              expect.objectContaining({ kind: "build", name: "Build it", risks: "Slow." }),
            ],
          }),
        );
      },
      { timeout: 3000 },
    );
    await userEvent.click(
      screen.getAllByRole("button", { name: "Remove this option" }).at(-1) as HTMLElement,
    );
    await press("Send it to Ruth");
    await waitFor(() => {
      expect(api.sendCase).toHaveBeenCalledWith("R-1");
    });
  });

  it("isn't sent while something is missing", async () => {
    const api = await open(
      BRIDGET,
      backed({
        ...{ case: aCase({ writes: true, returned: true }), caseFailed: true },
        caseNeeds: ["Say how we'll know it worked."],
      }),
    );
    expect(screen.getByText(/Ruth sent it back/)).toBeVisible();
    await press("Draft it with Claude");
    expect(api.draftCase).toHaveBeenCalledWith("R-1");
    await press("Send it to Ruth");
    expect(api.sendCase).not.toHaveBeenCalled();
    await press("Put it back in the queue");
    await waitFor(() => {
      expect(api.releaseCase).toHaveBeenCalledWith("R-1");
    });
  });

  it("is signed by the sponsor, or sent back with what to change", async () => {
    const api = await open(
      RUTH,
      backed({ case: aCase({ status: "sent" }), backs: true, waits: true }),
    );
    expect(screen.getByRole("button", { name: "Send it back" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Or send it back"), "Check the savings.");
    await press("Send it back");
    expect(api.returnCase).toHaveBeenCalledWith("R-1", "Check the savings.");
    await press("Sign as Ruth");
    expect(api.signCase).toHaveBeenCalledWith("R-1");
  });

  it.each([
    [{ status: "sent" }, "Ruth has it to sign."],
    [{ drafting: true }, "You can fill it in once the draft is here."],
    [{}, "Bridget is writing it."],
  ] as const)("says who has it, to anyone else: %o", async (over, says) => {
    await open(PETRA, backed({ case: aCase(over) }));
    expect(screen.getByText(says)).toBeVisible();
  });
});

describe("once the case is signed", () => {
  const REQUIREMENTS = { musts: "Type it once", nice: "", data: "", critical: "", limits: "" };
  const signed = (over: Partial<WorkRequest> = {}) =>
    aRequest({
      ...{ status: "decided", result: "go-ahead", sponsor: "Ruth", trail: aTrail(3) },
      ...{ decided: { at: "2026-12-03", reasons: "Worth it." }, casePage: aCasePage },
      ...{ case: aCase({ status: "signed" }), caseSignedAt: "2026-12-05" },
      requirements: REQUIREMENTS,
      ...over,
    });
  const approval = (step: ApprovalStep, over: object = {}) => ({
    ...{ step, agreed: true, who: "The board", note: null, by: "Petra", at: "2026-12-06" },
    ...over,
  });

  it("writes down who approved the money, and can put it right", async () => {
    const api = await open(BRIDGET, signed({ records: "money", waits: true }));
    expect(screen.getByRole("button", { name: "Yes, record it" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Who decided"), "The finance chief");
    await userEvent.type(screen.getByLabelText("Anything they said (optional)"), "By June.");
    await press("They said no");
    expect(api.recordApproval).toHaveBeenCalledWith("R-1", {
      ...{ step: "money", agreed: false, who: "The finance chief", note: "By June." },
    });
  });

  it("starts the release with whoever approved the money, and lists what was agreed", async () => {
    await open(
      PETRA,
      signed({
        records: "release",
        approvals: [
          approval("money", { who: "Finance", note: "By June." }),
          approval("board"),
          approval("team", { who: "Sam and Ravi" }),
          approval("plan", { agreed: false, who: "Ruth" }),
        ],
      }),
    );
    expect(screen.getByLabelText("Who decided")).toHaveValue("Finance");
    const agreed = screen.getByText("What's been agreed so far (5)").closest("details");
    const items = within(agreed as HTMLElement).getAllByRole("listitem");
    expect(items.map((each) => each.querySelector("b")?.textContent)).toEqual([
      ...["Ruth signed the case", "The board agreed", "Finance approved the money"],
      ...["The team: Sam and Ravi", "Ruth said no"],
    ]);
  });

  it("lets the last answer be changed", async () => {
    await open(PETRA, signed({ records: "plan", approvals: [approval("plan")] }));
    expect(screen.queryByLabelText("Who decided")).toBeNull();
    await press("That's not right");
    expect(screen.getByLabelText("Who decided")).toHaveValue("Ruth");
  });

  it.each([
    [PETRA, { takes: "project" }, "take", ["R-1", "project"]],
    [RAVI, { takes: "build" }, "take", ["R-1", "build"]],
    [SAM, { designs: true }, "pickUp", ["R-1"]],
  ] as const)("is picked up by whoever is next: %#", async (me, over, call, args) => {
    const api = await open(me, signed(over));
    await press("Pick it up");
    expect(api[call]).toHaveBeenCalledWith(...args);
  });

  it("finishes the requirements, once nothing is missing", async () => {
    const finishing = {
      finishes: true,
      designing: true,
      editsRequirements: true,
      architect: "Sam",
    };
    const api = await open(SAM, signed({ ...finishing, requirementsNeed: ["Say how critical."] }));
    expect(screen.getByRole("button", { name: "Finish the requirements" })).toBeDisabled();
    await userEvent.type(screen.getByLabelText("How critical"), "One day");
    await waitFor(
      () => {
        expect(api.saveRequirements).toHaveBeenCalledWith("R-1", { critical: "One day" });
      },
      { timeout: 3000 },
    );
  });

  it("starts the design from it", async () => {
    const api = await open(SAM, signed({ designing: true, architect: "Sam" }));
    await press("Start the design");
    expect(api.startDesign).toHaveBeenCalledWith("R-1");
    await waitFor(() => {
      expect(address()).toContain("draft/draft-1");
    });
  });

  describe("the build", () => {
    const condition = (n: number, over: object = {}) => ({
      ...{ decisionId: "DR-1", n, text: `Condition ${String(n)}`, dueOn: "2027-01-01" },
      ...{ state: "late" as const, accountable: { id: "p-ravi", name: "Ravi" }, evidence: [] },
      ...{ done: null, ...over },
    });
    const evidence = (kind: "evidence" | "more", note: string) => ({
      ...{ kind, note, by: "Ravi", at: "2026-12-10", reference: null },
    });
    const building = (over: object = {}, build: object = {}) =>
      signed({
        ...{ trail: aTrail(5), requirementsDoneAt: "2026-12-07", architect: "Sam" },
        delivery: {
          ...{ manager: "Petra", lead: "Ravi", takes: null, leads: false, links: false },
          ...{ answers: false, left: ["Confirm condition 1"], liveAt: null, benefitsOn: null },
          design: {
            ...{ id: "D-1", name: "Addresses", version: 1, decision: "DR-1" },
            sections: ["Data", "Systems"],
          },
          ...over,
          build: {
            conditions: [condition(1)],
            musts: [{ n: 1, text: "Type it once", section: null, test: null, passed: null }],
            changes: [],
            ...build,
          },
        },
      });

    it("lets the delivery lead show each condition, test each must-have and raise a change", async () => {
      const api = await open(RAVI, building({ leads: true }));
      expect(screen.getByText("Before it can go live")).toBeVisible();
      expect(screen.getByText("Say what shows 1 condition is met.")).toBeVisible();
      expect(screen.getByText("Add a passed test for 1 must-have.")).toBeVisible();
      await userEvent.type(screen.getByLabelText("What shows it's met?"), "Test 4");
      await press("Add it");
      expect(api.showMet).toHaveBeenCalledWith("R-1", condition(1), "Test 4");
      const test = screen.getByLabelText("What test shows it, and where is it?");
      await userEvent.type(test, "Form test");
      await press("It didn't");
      expect(api.linkMust).toHaveBeenLastCalledWith("R-1", 1, { test: "Form test", passed: false });
      await press("It passed");
      expect(api.linkMust).toHaveBeenLastCalledWith("R-1", 1, { test: "Form test", passed: true });
      await userEvent.type(
        screen.getByLabelText("Something isn't as it was signed?"),
        "A new supplier",
      );
      await press("This changed");
      expect(api.raiseChange).toHaveBeenCalledWith("R-1", "A new supplier");
    });

    it("lets a reviewer confirm what was shown, and answer a change", async () => {
      const change = { id: "c1", words: "A new supplier", by: "Ravi", at: "2026-12-11" };
      const api = await open(
        ALEX,
        building(
          { answers: true },
          {
            conditions: [
              condition(1, { evidence: [evidence("evidence", "Test 4")] }),
              condition(2, { evidence: [evidence("more", "Which test?")] }),
              condition(3, { done: { by: "Alex", at: "2026-12-12", proof: "Seen" } }),
            ],
            changes: [{ ...change, answer: null }],
          },
        ),
      );
      expect(screen.getByText(/Ravi asked for more/)).toBeVisible();
      expect(
        screen.getByText("Say whether the signed design still covers 1 change."),
      ).toBeVisible();
      expect(screen.getByText("Check what was shown for 1 condition, then confirm.")).toBeVisible();
      expect(screen.getByText(/Alex confirmed it on/)).toBeVisible();
      await userEvent.type(screen.getByLabelText("What did you check?"), "The report");
      await press("Confirm it's met");
      expect(api.confirmMet).toHaveBeenCalledWith("R-1", expect.anything(), "The report");
      const why = screen.getByLabelText("Does the signed design still cover it, and why?");
      await userEvent.type(why, "It names suppliers");
      await press("No, it needs a new version");
      expect(api.answerChange).toHaveBeenLastCalledWith("R-1", "c1", {
        ...{ covered: false, answer: "It names suppliers" },
      });
      await press("Yes, it's covered");
      expect(api.answerChange).toHaveBeenLastCalledWith("R-1", "c1", {
        ...{ covered: true, answer: "It names suppliers" },
      });
    });

    it("lets the architect say where the design does each thing", async () => {
      const api = await open(SAM, building({ links: true }));
      expect(screen.getByText(/pick where the design does each must-have/)).toBeVisible();
      expect(screen.queryByText(/nothing for you to do/)).toBeNull();
      await userEvent.selectOptions(screen.getByLabelText("Where the design does this"), "Data");
      expect(api.linkMust).toHaveBeenCalledWith("R-1", 1, { section: "Data" });
    });

    it("says what to do once a sponsor turns the results down, or a change isn't covered", async () => {
      const no = { step: "results" as const, agreed: false, who: "Ruth", note: "", by: "Ruth" };
      const done = [{ n: 1, text: "Type it once", section: "Data", test: "Form", passed: true }];
      const shown = [condition(1, { done: { by: "Alex", at: "2026-12-12", proof: "Seen" } })];
      const back = building({ leads: true }, { musts: done, conditions: shown });
      const approvals = [{ ...no, at: "2026-12-13" }];
      await open(RAVI, { ...back, approvals, waits: true });
      expect(screen.getByText("Test again: Ruth didn't accept the results.")).toBeVisible();
      cleanup();
      const answer = { covered: false, words: "No.", by: "Alex", at: "2026-12-12" };
      const changes = [{ id: "c1", words: "New", by: "Ravi", at: "2026-12-11", answer }];
      await open(SAM, { ...building({ links: true }, { changes }), waits: true });
      expect(screen.getByText(/^Send in a new version of the design/)).toBeVisible();
    });

    it("reads as finished once it's live", async () => {
      const trail = aTrail(6).map((each) =>
        each.name === "Check it delivered"
          ? { ...each, state: "next" as const, at: "2027-06-01" }
          : each,
      );
      const musts = [{ n: 1, text: "Type it once", section: "Data", test: "Form", passed: true }];
      const answer = { covered: true, words: "It does.", by: "Alex", at: "2026-12-12" };
      const changes = [{ id: "c1", words: "New", by: "Ravi", at: "2026-12-11", answer }];
      const live = building({ leads: true, liveAt: "2026-12-20" }, { musts, changes });
      await open(RAVI, { ...live, trail });
      expect(screen.getByText(/It's live. Ruth is asked on/)).toBeVisible();
      expect(screen.getByText(/Live since/)).toBeVisible();
      expect(screen.getByText("Still covered")).toBeVisible();
      expect(screen.getByText("In the design: Data")).toBeVisible();
      expect(screen.queryByRole("button", { name: "This changed" })).toBeNull();
    });
  });
});

describe("the list", () => {
  const summary = (id: string, over: Partial<WorkRequest>) =>
    aRequest({ id, title: `Request ${id}`, ...over });
  const signed = { result: "go-ahead", status: "decided" } as const;

  it.each([
    ["Waiting on you", { status: "sent", waits: true, backs: true }, "Decide whether to back it"],
    [
      "Waiting on you",
      { ...signed, waits: true, case: { status: "sent" } },
      "Sign the business case",
    ],
    ["Waiting on you", { ...signed, asks: "you", case: {} }, "Answer Bridget"],
    [
      "Ready to write up",
      { ...signed, case: { writer: null, takes: true } },
      "Write the business case",
    ],
    ["Cases you wrote", { ...signed, case: { writes: true } }, "Finish the business case"],
    ["You sponsor", { ...signed, backs: true, case: {} }, "Bridget is writing the case"],
    [
      "Ready to design",
      { ...signed, designs: true, case: { status: "signed" } },
      "Pick it up to design",
    ],
    ["Waiting on you", { own: true }, "Finish it and pick a sponsor"],
    ["Your requests", { own: true, status: "joined" }, "Follow the one you joined"],
    [
      "You follow",
      { ...signed, trail: aTrail(3), case: { status: "signed" } },
      /^Waiting on whoever/,
    ],
    [
      "You follow",
      {
        ...{ ...signed, case: { status: "signed" } },
        trail: aTrail(3, { state: "stopped", who: "The board" }),
      },
      "The board said no",
    ],
    ["You follow", { status: "sent", sponsor: "Ruth" }, "Waiting on Ruth"],
  ] as const)("puts it under %s: %o", async (title, over, next) => {
    const { case: written, ...rest } = over as { case?: object };
    const row = summary("R-2", { ...rest, case: written ? aCase(written) : null });
    const api = fakeRequests(row);
    at("early-checks");
    openApp(RUTH, { requests: api });
    const list = await screen.findByRole("list", { name: title });
    expect(within(list).getByText("Request R-2")).toBeVisible();
    expect(within(list).getByText(next)).toBeVisible();
  });

  it("says what each person is there to do", async () => {
    const api = fakeRequests(aRequest());
    api.list.mockResolvedValue([]);
    at("early-checks");
    openApp(RUTH, { requests: api });
    expect(await screen.findByText(/Each one shows here once someone sends it/)).toBeVisible();
    await press("Raise a request");
    expect(screen.getByRole("textbox", { name: "What would you like to change?" })).toBeVisible();
  });
});
