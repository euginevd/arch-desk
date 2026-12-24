import { cleanup, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Home, Me, ToSign } from "../api";
import { aCondition } from "../test-utils/decisions";
import { aDesign, aHome } from "../test-utils/designs";
import { aRow, aStage } from "../test-utils/go-live";
import { at, openApp, someone } from "../test-utils/open";

type Work = NonNullable<Home["namedArchitect"]>;

const work = (over: Partial<Work> = {}): Work => ({
  toSign: [],
  stopped: [],
  messages: [],
  exceptions: [],
  conditions: [],
  pattern: null,
  goLive: [],
  figures: { underWay: 0, stuck: 0, withTeams: 0, exceptionsEnding: 0, signedThisMonth: 0 },
  ...over,
});
const toSign = (over: Partial<ToSign> = {}): ToSign => ({
  ...aDesign(),
  draft: {
    result: "approve-with-conditions",
    summary: "It does its job.",
    recommended: [],
    conditions: 2,
    context: "Five agents read a photo. A person decides every claim.",
    open: [
      {
        ...{ id: "F-01", title: "Words in a payment could steer the agents", level: "high" },
        ...{ why: "Anyone can type one.", rule: "STD-904" },
      },
      {
        ...{ id: "F-02", title: "Nobody owns the store", level: "medium" },
        ...{ why: "It has no owner.", rule: "STD-901" },
      },
    ],
    fixed: 1,
    coverage: {
      finished: ["security-architect", "chief-architect"],
      of: 2,
      standards: 6,
      builtIn: false,
    },
  },
  ...over,
});
function open(me: Me, home: Partial<Home>) {
  at("home");
  openApp(me, { home: { get: vi.fn(() => Promise.resolve(aHome(home))) } });
}
const links = async (name: string) =>
  within(await screen.findByRole(name === "Review queue" ? "table" : "list", { name }))
    .getAllByRole("link")
    .map((row) => ({ to: row.getAttribute("href"), says: row.textContent }));

const ALEX = someone("named_architect");

describe("a reviewer's Home", () => {
  it("puts the first one on its own, says why it's first, and queues only the rest", async () => {
    const quick = toSign({
      id: "D-0002",
      name: "Branch roster",
      openFindings: 0,
      serious: { high: 0, medium: 0 },
      draft: null,
    });
    const first = toSign({ serious: { high: 1, medium: 1 } });
    open(ALEX, { namedArchitect: work({ toSign: [first, quick] }) });
    const next = within(await screen.findByRole("region", { name: "Priority review" }));
    expect(next.getByRole("heading", { name: "Claim photo reader" })).toBeVisible();
    expect(next.getByText("First because of 1 high-severity finding.")).toBeVisible();
    expect(next.getByText("The Chief reviewer recommends approval with conditions.")).toBeVisible();
    expect(next.getByText("Five agents read a photo. A person decides every claim.")).toBeVisible();
    expect(next.getByText("1 high-severity finding")).toBeVisible();
    expect(next.getByText("Nobody owns the store")).toBeVisible();
    expect(next.getByText("1 fixed in this version")).toBeVisible();
    expect(next.getByText("All two AI reviewers finished")).toBeVisible();
    expect(next.getByText("6 standards checked")).toBeVisible();
    expect(next.getByText("2 findings to assess")).toBeVisible();
    expect(next.getByText("4 working days left")).toBeVisible();
    expect(next.getByRole("link", { name: "Review and decide" })).toHaveAttribute(
      "href",
      "#/designs/D-0001",
    );
    const serious = within(next.getByRole("list", { name: "High-risk findings" }));
    expect(serious.getByRole("link")).toHaveAttribute("href", "#/designs/D-0001/F-01");
    expect(screen.getByText("2 designs are awaiting your decision.")).toBeVisible();
    expect(screen.getByText("1 more design needs you")).toBeVisible();
    expect((await links("Review queue")).map(({ to }) => to)).toEqual(["#/designs/D-0002"]);
    expect(screen.getByText("No open findings")).toBeVisible();
  });

  it("gives no reason for the only one, and says when no AI model did the review", async () => {
    const only = toSign({ serious: { high: 0, medium: 0 } });
    const coverage = { finished: [], of: 5, standards: 58, builtIn: true };
    if (only.draft) only.draft = { ...only.draft, open: [], coverage };
    open(ALEX, { namedArchitect: work({ toSign: [only] }) });
    const next = await screen.findByRole("region", { name: "Priority review" });
    expect(next).not.toHaveTextContent("First because");
    expect(next).toHaveTextContent("Built-in checks only, with no AI model");
    expect(next).not.toHaveTextContent("58");
  });

  it("says a tie on the same due date is broken by the longest wait", async () => {
    const calm = { serious: { high: 0, medium: 0 }, dueOn: "2099-01-05" };
    open(ALEX, {
      namedArchitect: work({ toSign: [toSign(calm), toSign({ ...calm, id: "D-2" })] }),
    });
    expect(await screen.findByText("First because of the longest wait.")).toBeVisible();
  });

  it("says a tie is broken by the due date", async () => {
    const calm = { serious: { high: 0, medium: 0 }, dueOn: "2099-01-05" };
    open(ALEX, {
      namedArchitect: work({
        toSign: [toSign(calm), toSign({ ...calm, id: "D-2", dueOn: "2099-01-06" })],
      }),
    });
    expect(await screen.findByText("First because of the earliest due date.")).toBeVisible();
  });

  it("lists messages, go-live reviews and stopped reviews that wait on them", async () => {
    open(ALEX, {
      namedArchitect: work({
        messages: [
          {
            ...{ id: "m-2", design: { id: "D-0006", name: "Claim photo reader" }, team: "Claims" },
            ...{ by: "Sam Rivera", words: `Is that enough? ${"We can change it. ".repeat(20)}` },
            ...{ finding: "F-01", comment: null, at: new Date().toISOString() },
          },
        ],
        goLive: [aRow("D-7", "Shop assistant", aStage("sign", "architect", "Sign it"))],
        stopped: [
          aDesign({
            id: "D-0008",
            review: { id: "R-0008", status: "stopped" },
            stuck: { kind: "stopped", reason: "It failed twice." },
          }),
        ],
      }),
    });
    expect(await screen.findByText("Nothing needs your decision right now.")).toBeVisible();
    const [message, goLive] = await links("Also waiting on you");
    const [stopped] = await links("Review queue");
    expect(message?.to).toBe("#/designs/D-0006/messages/m-2");
    expect(message?.says).toContain("Is that enough?");
    expect(message?.says.length).toBeLessThan(200);
    expect(goLive?.to).toBe("#/go-live/D-7");
    expect(screen.getByText("1 design needs you: 1 interrupted review.")).toBeVisible();
    expect(stopped?.to).toBe("#/designs/D-0008");
    // It couldn't be assessed, so nothing about it is called a risk.
    const row = screen.getByRole("row", { name: /It failed twice/ });
    expect(row).toHaveTextContent("Review interrupted");
    expect(row).not.toHaveTextContent(/severity|risk/i);
  });

  it("leaves out every card that has nothing to show", async () => {
    open(ALEX, { namedArchitect: work() });
    expect(await screen.findByText("Nothing needs your decision right now.")).toBeVisible();
    expect(screen.getByText("No designs are awaiting your decision.")).toBeVisible();
    for (const name of ["Review queue", "Upcoming governance deadlines", "Emerging patterns"]) {
      expect(screen.queryByRole("heading", { name })).toBeNull();
    }
  });

  it("asks a reviewer for a review, and tells the approver what one said", async () => {
    const said = [{ by: "Noah Williams", result: "send-back" as const }];
    const draft = toSign().draft && { ...toSign().draft, recommended: said };
    open(ALEX, { namedArchitect: work({ toSign: [toSign({ draft } as Partial<ToSign>)] }) });
    const next = await screen.findByRole("region", { name: "Priority review" });
    expect(next).toHaveTextContent("Noah Williams recommends requesting changes");
    cleanup();
    open(someone("reviewer"), { namedArchitect: work({ toSign: [toSign()] }) });
    const first = await screen.findByRole("region", { name: "Priority review" });
    expect(within(first).getByRole("link", { name: "Review and recommend" })).toBeVisible();
    expect(screen.queryByText("Upcoming governance deadlines")).toBeNull();
  });

  it("keeps to go-live checks while Architecture is off", async () => {
    open(
      { ...ALEX, features: ["assurance-team"] },
      {
        namedArchitect: work({
          toSign: [toSign()],
          conditions: [aCondition()],
          goLive: [aRow("D-7", "Shop assistant", aStage("sign", "architect", "Sign it"))],
        }),
      },
    );
    expect((await links("Waiting on you")).map(({ to }) => to)).toEqual(["#/go-live/D-7"]);
    expect(screen.queryByRole("region", { name: "Priority review" })).toBeNull();
    expect(screen.queryByText("Upcoming governance deadlines")).toBeNull();
    expect(screen.queryByRole("link", { name: "View all reviews" })).toBeNull();
  });

  it("shows the dates they set, the nearest first, and a gap several designs share", async () => {
    open(ALEX, {
      namedArchitect: work({
        conditions: [aCondition()],
        exceptions: [
          {
            ...{ id: "E-0001", designId: "D-0004", designName: "Policy wording search" },
            ...{ title: "One login is shared", rule: "STD-901", endsOn: "2027-01-04" },
            ...{ state: "ended" as const, daysLeft: -1, fixAsked: null },
          },
        ],
        pattern: {
          rule: "STD-903",
          name: "Untrusted words",
          days: 90,
          designs: [
            { id: "D-1", name: "One", finding: "F-03" },
            { id: "D-2", name: "Two", finding: "F-01" },
          ],
        },
      }),
    });
    const dates = await links("Upcoming governance deadlines");
    expect(dates.map((each) => each.to)).toEqual(["#/decisions/E-0001", "#/decisions/conditions"]);
    expect(dates[0]?.says).toContain("Late, was due 4 Jan 2027");
    expect(screen.getByRole("region", { name: "Emerging patterns" })).toHaveTextContent(
      "Two designs in 90 days missed Untrusted words: One, Two.",
    );
    expect(screen.getByRole("link", { name: "One" })).toHaveAttribute("href", "#/designs/D-1/F-03");
  });

  it("shows the server's reason when it can't load", async () => {
    at("home");
    openApp(ALEX, { home: { get: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });
});
