import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type DecisionsApi, type Me } from "../api";
import { aCondition, anException, aRow, aTrail, fakeDecisions } from "../test-utils/decisions";
import { at, go, openApp, someone } from "../test-utils/open";

const ALEX = someone("named_architect");
const ALEX_ID = { id: "p-alex", name: "Alex Reid" };
const ORIGIN = {
  tool: "A coding agent",
  says: "This review was made in a coding agent.",
  rulesNote: "It used rules version 1, which wasn't the published version.",
};

const open = (me: Me = ALEX, over: Partial<DecisionsApi> = {}) => {
  const decisions = fakeDecisions(over);
  openApp(me, { decisions });
  return decisions;
};

/** The link in the first exception. */
const exception = async () =>
  within(await rowOf(/E-0001/)).getByRole("link", { name: /Customer names/ });
/** A row of the register. A condition names its record too, so that alone isn't enough. */
const record = async (name: RegExp) =>
  within(await screen.findByRole("table", { name: "Decision register" })).findByRole("row", {
    name,
  });
const rowOf = (name: RegExp) => screen.findByRole("row", { name });

beforeEach(() => {
  at("decisions");
});

describe("the register", () => {
  it("shows each decision, and sends a draft to its review page to be signed", async () => {
    open();
    const draft = await rowOf(/Travel claims/);
    expect(within(draft).getByRole("link")).toHaveAttribute("href", "#/designs/D-DR-0004");
    // What was decided and where the record is up to are two columns.
    expect(draft).toHaveTextContent("Not decided");
    expect(draft).toHaveTextContent("Awaiting signature");
    const back = await rowOf(/Fraud scoring/);
    expect(within(back).getByRole("link")).toHaveAttribute("href", "#/decisions/DR-0003");
    expect(back).toHaveTextContent("Changes requested");
    expect(back).toHaveTextContent("Closed");
    expect(await record(/DR-0002/)).toHaveTextContent("18 Dec 2026");
  });

  it("marks one made in a coding agent, and one made with other rules", async () => {
    open(ALEX, {
      list: () =>
        Promise.resolve([
          aRow("DR-0002", "Old rules", "signed", { origin: ORIGIN }),
          aRow("DR-0001", "Same rules", "signed", { origin: { ...ORIGIN, rulesNote: null } }),
        ]),
    });
    const old = await rowOf(/Old rules/);
    expect(old).toHaveTextContent("Coding agent");
    expect(old).toHaveTextContent("Not the published rules");
    const same = await rowOf(/Same rules/);
    expect(same).toHaveTextContent("Coding agent");
    expect(same).not.toHaveTextContent("Not the published rules");
  });

  it("narrows by status, system, team, project team, signer and words, and exports the same", async () => {
    const user = userEvent.setup();
    const { list } = open();
    await user.click(await screen.findByRole("button", { name: "Filters" }));
    await screen.findByRole("option", { name: "Alex Reid" });
    await user.click(screen.getByRole("button", { name: /^Signed/ }));
    expect(screen.getByRole("button", { name: /^Signed/ })).toHaveAttribute("aria-pressed", "true");
    for (const [label, name] of [
      ["Design", "Policy search"],
      ["AI team", "Architecture Team"],
      ["Business domain", "Claims"],
      ["Signatory", "Alex Reid"],
      ["Agent version", "chief-architect@1.1.0"],
      ["Outcome", "Approved"],
    ] as const) {
      await user.selectOptions(screen.getByRole("combobox", { name: label }), name);
    }
    expect(screen.getByRole("button", { name: "Filters, 5 on" })).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search decisions" }), "policy");
    const all = {
      status: "signed,rejected",
      system: "D-0001",
      team: "architecture",
      projectTeam: "claims",
      signedBy: "p-alex",
      agent: "chief-architect@1.1.0",
      outcome: "approve",
      q: "policy",
    };
    await waitFor(() => {
      expect(list).toHaveBeenLastCalledWith(all);
    });
    expect(screen.getByRole("link", { name: "Export" })).toHaveAttribute(
      "href",
      `/api/work/decisions/export?${new URLSearchParams(all).toString()}`,
    );
    await user.click(screen.getByRole("button", { name: /^All/ }));
    expect(list).toHaveBeenLastCalledWith({ ...all, status: undefined });
  });

  it("says when nothing matches, and shows them all again", async () => {
    const user = userEvent.setup();
    open(ALEX, {
      list: (filter) =>
        Promise.resolve(filter?.q ? [] : [aRow("DR-0002", "Policy search", "signed")]),
    });
    await record(/DR-0002/);
    await user.type(screen.getByRole("searchbox"), "zzz");
    await user.click(await screen.findByRole("button", { name: "Show them all" }));
    expect(await record(/DR-0002/)).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it.each([
    ["named_architect", /once the AI review has drafted it/],
    ["risk_audit", /once a named architect has signed it/],
  ] as const)("says what will show here when it's empty (%s)", async (role, words) => {
    open(someone(role), { list: () => Promise.resolve([]), exceptions: () => Promise.resolve([]) });
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Exceptions/ })).not.toBeInTheDocument();
  });

  it("says why it didn't load, then clears that once it does", async () => {
    const user = userEvent.setup();
    const list = vi
      .fn<DecisionsApi["list"]>()
      .mockRejectedValueOnce(new ApiError(500, "The register didn't load."))
      .mockResolvedValue([aRow("DR-0002", "Policy search", "signed")]);
    open(ALEX, { list, exceptions: () => Promise.reject(new ApiError(500, "No answer.")) });
    expect(await screen.findByText("The register didn't load.")).toBeInTheDocument();
    expect(await screen.findByText(/Exceptions: No answer/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Signed/ }));
    expect(await record(/DR-0002/)).toBeInTheDocument();
    expect(screen.queryByText("The register didn't load.")).not.toBeInTheDocument();
  });

  it("gives risk and audit nothing to change", async () => {
    const user = userEvent.setup();
    open(someone("risk_audit"), {
      list: () => Promise.resolve([aRow("DR-0002", "Policy search", "signed")]),
    });
    await record(/DR-0002/);
    expect(screen.getByRole("link", { name: "Export" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Awaiting|Closed)/ })).not.toBeInTheDocument();
    await user.click(await exception());
    const drawer = await screen.findByRole("dialog", { name: "Exception" });
    expect(
      within(drawer).queryByRole("button", { name: /Ask|Renew|Close it|Assign/ }),
    ).not.toBeInTheDocument();
  });
});

describe("the rule behind a finding", () => {
  it.each([
    ["administrator", "#/standards/STD-901"],
    ["risk_audit", undefined],
  ] as const)("opens only for someone who can read the standards (%s)", async (role, to) => {
    at("decisions/DR-0002");
    open(someone(role));
    const drawer = within(await screen.findByRole("dialog", { name: "Decision record" }));
    await drawer.findByRole("heading", { name: "Findings" });
    const [link] = drawer.queryAllByRole("link", { name: "STD-901" });
    expect(link?.getAttribute("href")).toBe(to);
  });
});

describe("the oversight view", () => {
  const owed = () => screen.findByRole("region", { name: "What's outstanding" });

  it("counts what's owed first, with nothing to decide", async () => {
    open(someone("administrator"), {
      conditions: () =>
        Promise.resolve([
          aCondition(),
          aCondition({ n: 2, state: "late", daysLeft: -3 }),
          aCondition({
            n: 3,
            state: "done",
            done: { by: "Alex Reid", at: "2026-12-20", proof: "Seen." },
          }),
        ]),
      exceptions: () =>
        Promise.resolve([
          anException({ state: "ending" }),
          anException({ id: "E-0002", state: "ended", daysLeft: -2 }),
        ]),
    });
    expect(await screen.findByRole("heading", { name: "Decision log" })).toBeVisible();
    expect(screen.getByText("Oversight view")).toBeVisible();
    await waitFor(async () => {
      expect(await owed()).toHaveTextContent("Outstanding approval conditions21 overdue");
    });
    expect(await owed()).toHaveTextContent("Expiring exceptions11 exception expired");
    expect(await owed()).toHaveTextContent("Only a named architect can sign a decision");
    expect(screen.queryByRole("button", { name: /Mark as met/ })).toBeNull();
  });

  it("shows a real nothing as 0", async () => {
    const none = { conditions: () => Promise.resolve([]), exceptions: () => Promise.resolve([]) };
    open(someone("administrator"), none);
    await waitFor(async () => {
      expect(await owed()).toHaveTextContent(
        "Outstanding approval conditions0Expiring exceptions0",
      );
    });
  });

  it("isn't there for an architect, who decides", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Decisions" })).toBeVisible();
    await rowOf(/Travel claims/);
    expect(screen.queryByText("Oversight view")).toBeNull();
  });
});

describe("conditions", () => {
  it("lists the nearest first, and keeps what showed one was met", async () => {
    at("decisions/conditions");
    const user = userEvent.setup();
    const late = aCondition({ n: 2, text: "Test a restore", state: "late", daysLeft: -2 });
    const done = aCondition({
      ...{ n: 3, text: "Name an owner", state: "done" },
      done: { by: "Alex Reid", at: "2026-12-20T01:00:00Z", proof: "It's in the register." },
    });
    const { trail } = open(ALEX, {
      conditions: () => Promise.resolve([late, aCondition(), done]),
    });
    const list = within(
      await screen.findByRole("table", { name: "Outstanding approval conditions" }),
    );
    expect(list.getAllByRole("row")[1]).toHaveTextContent("2 days overdue");
    expect(list.queryByText("Name an owner")).toBeNull();
    // The address is this page, not a record.
    expect(trail).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Show 1 met" }));
    expect(list.getByText(/It's in the register/)).toBeInTheDocument();
  });

  const EVIDENCE = { kind: "evidence", at: "2026-12-21T01:00:00Z", by: "Sam Rivera" } as const;
  const given = {
    text: "Test a restore",
    evidence: [{ ...EVIDENCE, note: "It ran on Monday.", reference: "CHG-1204" }],
  };
  const openReview = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await screen.findByRole("button", { name: `${name}: Test a restore` }));
    return within(await screen.findByRole("dialog"));
  };

  it("close only with a named owner, the team's evidence and a person's word", async () => {
    const user = userEvent.setup();
    const { conditionDone } = open(ALEX, {
      conditions: () =>
        Promise.resolve([
          aCondition({ ...given, accountable: { id: "p-tom", name: "Sam Rivera" } }),
        ]),
    });
    expect(await rowOf(/Test a restore/)).toHaveTextContent("Evidence to review");
    const box = await openReview(user, "Review evidence");
    expect(box.getByText("CHG-1204")).toBeInTheDocument();
    const confirm = box.getByRole("button", { name: "Confirm it's met" });
    expect(confirm).toBeDisabled();
    await user.type(box.getByRole("textbox"), "I read the report. ");
    await user.click(confirm);
    expect(conditionDone).toHaveBeenCalledWith("DR-0002", 1, "I read the report.");
    expect(
      await screen.findByText("Condition met for Policy search, confirmed in your name."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("need an owner first, and more evidence can be asked for", async () => {
    const user = userEvent.setup();
    const { askForMore, ownCondition } = open(ALEX, {
      conditions: () => Promise.resolve([aCondition(given)]),
    });
    expect(await rowOf(/Test a restore/)).toHaveTextContent("Not assigned");
    const box = await openReview(user, "Review evidence");
    await user.type(box.getByRole("textbox"), "Which restore?");
    expect(box.getByRole("button", { name: "Confirm it's met" })).toBeDisabled();
    await box.findByRole("option", { name: "Sam Rivera, Claims" });
    await user.selectOptions(box.getByRole("combobox"), "p-tom");
    await user.click(box.getByRole("button", { name: "Assign owner" }));
    expect(ownCondition).toHaveBeenCalledWith("DR-0002", 1, "p-tom");
    // What was typed is still there.
    await user.click(box.getByRole("button", { name: "Ask for more" }));
    expect(askForMore).toHaveBeenCalledWith("DR-0002", 1, "Which restore?");
    expect(await screen.findByText("Claims has been asked for more evidence.")).toBeInTheDocument();
  });

  it("can't be confirmed while there's no evidence", async () => {
    const user = userEvent.setup();
    open(ALEX, { conditions: () => Promise.resolve([aCondition({ text: "Test a restore" })]) });
    const box = await openReview(user, "Assign owner");
    expect(box.getByText(/No evidence yet/)).toBeInTheDocument();
    expect(box.queryByRole("button", { name: "Confirm it's met" })).toBeNull();
  });

  it("are only for reading by risk and audit", async () => {
    open(someone("risk_audit"));
    await screen.findByRole("table", { name: "Outstanding approval conditions" });
    expect(screen.queryByRole("button", { name: /Assign owner|Review evidence/ })).toBeNull();
  });
});

describe("exceptions", () => {
  const openIt = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await exception());
    return within(await screen.findByRole("dialog", { name: "Exception" }));
  };

  it("puts the ones ending within a month at the top, with the rest a click away", async () => {
    const user = userEvent.setup();
    open(ALEX, {
      exceptions: () =>
        Promise.resolve([
          anException({ daysLeft: 0 }),
          anException({ id: "E-2", designName: "Gone", state: "ended", daysLeft: -1 }),
          anException({ id: "E-3", designName: "Later on", state: "current", daysLeft: 80 }),
          anException({ id: "E-4", designName: "All done", state: "closed" }),
        ]),
    });
    expect(await screen.findByText("Expires today")).toBeInTheDocument();
    expect(screen.getByText("Expired 1 day ago")).toBeInTheDocument();
    expect(screen.queryByText("Later on")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show 1 expiring later" }));
    expect(screen.getByText("80 days left")).toBeInTheDocument();
    expect(screen.queryByText("All done")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide the later ones" }));
    expect(screen.queryByText("Later on")).not.toBeInTheDocument();
  });

  it("opens one at its own address", async () => {
    at("decisions/E-0001");
    const { trail } = open();
    expect(await screen.findByRole("dialog", { name: "Exception" })).toBeInTheDocument();
    expect(trail).not.toHaveBeenCalled();
  });

  it("says when none end within a month", async () => {
    open(ALEX, {
      exceptions: () => Promise.resolve([anException({ state: "current", daysLeft: 80 })]),
    });
    expect(await screen.findByText("None expire within a month.")).toBeInTheDocument();
  });

  it("asks the project team for the fix", async () => {
    const user = userEvent.setup();
    const { askForFix, exceptions } = open();
    const drawer = await openIt(user);
    await user.click(drawer.getByRole("button", { name: "Ask for the fix" }));
    await user.type(drawer.getByRole("textbox"), " January is close. ");
    await user.click(drawer.getByRole("button", { name: "Ask for the fix" }));
    expect(await screen.findByText("Claims has been asked for the fix.")).toBeInTheDocument();
    expect(window.location.hash).toBe("#/decisions");
    expect(askForFix).toHaveBeenCalledWith("E-0001", "January is close.");
    expect(exceptions).toHaveBeenCalledTimes(2);
  });

  it("renews it by 30 days with a reason, and says why when it can't", async () => {
    const user = userEvent.setup();
    const extend = vi
      .fn<DecisionsApi["extend"]>()
      .mockRejectedValueOnce(new ApiError(409, "It was extended already."))
      .mockResolvedValue({ id: "E-0002", endsOn: "2027-02-03" });
    const riskOwner = { id: "p-tom", name: "Sam Rivera" };
    open(ALEX, { extend, exceptions: () => Promise.resolve([anException({ riskOwner })]) });
    const drawer = await openIt(user);
    await user.click(drawer.getByRole("button", { name: "Renew by 30 days" }));
    const send = drawer.getByRole("button", { name: "Renew by 30 days" });
    expect(send).toBeDisabled();
    await user.type(drawer.getByRole("textbox", { name: /Why it needs longer/ }), "Two more weeks");
    await user.click(send);
    expect(await drawer.findByText("It was extended already.")).toBeInTheDocument();
    await user.click(send);
    expect(await screen.findByText("Renewed to 3 Feb 2027, as E-0002.")).toBeInTheDocument();
    expect(extend).toHaveBeenLastCalledWith("E-0001", "Two more weeks");
  });

  it("shows a fix already asked for, and a step can be cancelled", async () => {
    const user = userEvent.setup();
    const fixAsked = { by: "Alex Reid", at: "2026-12-20T01:00:00Z", note: "Before January." };
    open(ALEX, {
      exceptions: () =>
        Promise.resolve([anException({ fixAsked, extends: "E-0000", riskOwner: ALEX_ID })]),
    });
    const drawer = await openIt(user);
    expect(drawer.getByText("Before January.")).toBeInTheDocument();
    expect(drawer.getByText(/which renewed E-0000/)).toBeInTheDocument();
    expect(drawer.queryByRole("button", { name: "Ask for the fix" })).not.toBeInTheDocument();
    await user.click(drawer.getByRole("button", { name: "Renew by 30 days" }));
    await user.click(drawer.getByRole("button", { name: "Cancel" }));
    expect(drawer.queryByRole("textbox")).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("an exception's risk owner, and closing it", () => {
  it("is someone other than who approved it, and has to be named before it's renewed", async () => {
    const user = userEvent.setup();
    const { ownException, closeException } = open();
    await user.click(await exception());
    const drawer = within(await screen.findByRole("dialog", { name: "Exception" }));
    expect(drawer.getByRole("button", { name: "Renew by 30 days" })).toBeDisabled();
    await drawer.findByRole("option", { name: "Alex Reid" });
    // Priya approved it.
    expect(drawer.queryByRole("option", { name: "Priya Natarajan" })).toBeNull();
    await user.selectOptions(drawer.getByRole("combobox"), "p-tom");
    await user.click(drawer.getByRole("button", { name: "Assign owner" }));
    expect(ownException).toHaveBeenCalledWith("E-0001", "p-tom");
    expect(await screen.findByText("Risk owner assigned.")).toBeInTheDocument();

    await user.click(drawer.getByRole("button", { name: "Close it" }));
    const close = drawer.getByRole("button", { name: "Close the exception" });
    expect(close).toBeDisabled();
    await user.type(drawer.getByRole("textbox"), "Names stay home now.");
    await user.click(close);
    expect(closeException).toHaveBeenCalledWith("E-0001", "Names stay home now.");
    expect(await screen.findByText("E-0001 is closed.")).toBeInTheDocument();
  });
});

describe("one record's trail", () => {
  it("shows what happened, and links the old record and the new one both ways", async () => {
    const old = aTrail({
      id: "DR-0001",
      status: "superseded",
      replaces: null,
      replacedBy: "DR-0002",
      exceptions: [],
    });
    at("decisions/DR-0002");
    const { trail } = open(ALEX, {
      trail: vi.fn((id: string) => Promise.resolve(id === "DR-0001" ? old : aTrail())),
    });
    const drawer = within(await screen.findByRole("dialog", { name: "Decision record" }));
    expect(await drawer.findByText("Signed by Alex Reid")).toBeInTheDocument();
    expect(drawer.getByText("Architecture Team reviewed it")).toBeInTheDocument();
    expect(drawer.getByText("Draft edited by Alex Reid")).toBeInTheDocument();
    expect(drawer.getByText("The design does its job.")).toBeInTheDocument();
    expect(drawer.getByRole("link", { name: /evidence pack/ })).toHaveAttribute(
      "href",
      "/api/work/decisions/DR-0002/pack",
    );
    expect(drawer.getByRole("link", { name: /older decision it superseded/ })).toHaveAttribute(
      "href",
      "#/decisions/DR-0001",
    );
    go("decisions/DR-0001");
    expect(await screen.findByRole("link", { name: /that superseded it/ })).toHaveAttribute(
      "href",
      "#/decisions/DR-0002",
    );
    expect(trail).toHaveBeenLastCalledWith("DR-0001");
  });

  it("links the threat model, and says when it isn't part of the decision", async () => {
    const threatModel = { id: "TM-0003", sha256: "f".repeat(64), threats: 4, own: true };
    at("decisions/DR-0002");
    open(ALEX, { trail: () => Promise.resolve(aTrail({ threatModel })) });
    const link = await screen.findByRole("link", { name: "TM-0003" });
    expect(link).toHaveAttribute("href", "/api/work/decisions/DR-0002/threat-model");
    expect(link.closest("dd")).toHaveTextContent("4 threats. Written after the decision");
  });

  it("says a coding agent made it, with which rules, and has no pack until it's signed", async () => {
    at("decisions/DR-0002");
    open(ALEX, {
      trail: () =>
        Promise.resolve(
          aTrail({
            status: "draft",
            origin: ORIGIN,
            signed: null,
            findings: [],
            exceptions: [],
            edits: [],
            replaces: null,
            rules: { source: "example-org/rules", version: null, commit: null },
          }),
        ),
    });
    expect(await screen.findByText(ORIGIN.says)).toBeInTheDocument();
    expect(screen.getByText(ORIGIN.rulesNote)).toBeInTheDocument();
    expect(screen.getByText("Reviewed in a coding agent")).toBeInTheDocument();
    expect(screen.getByText("No findings")).toBeInTheDocument();
    expect(screen.getByText("Waiting for a named architect")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read it and decide" })).toHaveAttribute(
      "href",
      "#/designs/D-0001",
    );
    expect(screen.queryByRole("link", { name: /evidence pack/ })).not.toBeInTheDocument();
    // Version 1 isn't the one it replaced, so it's listed.
    expect(screen.getByRole("link", { name: "Version 1, DR-0001" })).toBeInTheDocument();
  });

  it("shows why one was sent back, and closes to the register", async () => {
    const user = userEvent.setup();
    at("decisions/DR-0002");
    open(ALEX, {
      trail: () =>
        Promise.resolve(
          aTrail({
            status: "sent-back",
            signed: null,
            sentBack: { by: "Alex Reid", at: "2026-12-11T01:00:00Z", reasons: "Fix F-01 first." },
          }),
        ),
    });
    expect(await screen.findByText("Changes requested by Alex Reid")).toBeInTheDocument();
    expect(screen.getByText("Fix F-01 first.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(window.location.hash).toBe("#/decisions");
  });

  it("says when a record isn't there, or isn't theirs to see", async () => {
    at("decisions/DR-9999");
    open(ALEX, { trail: () => Promise.reject(new ApiError(404, "There's no such decision.")) });
    expect(await screen.findByText("There's no such decision.")).toBeInTheDocument();
  });
});
