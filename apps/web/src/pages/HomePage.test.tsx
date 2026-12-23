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
    weigh: "Words in a payment could steer the agents",
    fixed: ["Drafting runs in Sydney"],
  },
  ...over,
});
function open(me: Me, home: Partial<Home>) {
  at("home");
  openApp(me, { home: { get: vi.fn(() => Promise.resolve(aHome(home))) } });
}
const links = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("link")
    .map((row) => ({ to: row.getAttribute("href"), says: row.textContent }));

const ALEX = someone("named_architect");

describe("a named architect's Home", () => {
  it("opens on the next decision as a question, with what else waits under it", async () => {
    const quick = toSign({
      id: "D-0002",
      name: "Branch roster",
      serious: { high: 0, medium: 0 },
      draft: null,
    });
    open(ALEX, { namedArchitect: work({ toSign: [toSign(), quick] }) });
    const next = within(await screen.findByRole("region", { name: "Your next decision" }));
    expect(
      next.getByRole("heading", { name: "Can Claim photo reader go ahead with two conditions?" }),
    ).toBeVisible();
    expect(next.getByRole("link", { name: "Open the decision" })).toHaveAttribute(
      "href",
      "#/designs/D-0001",
    );
    expect(next.getByText("Medium risk")).toBeVisible();
    expect(next.getByText("4 days left")).toBeVisible();
    expect(screen.getByText("Two designs are waiting on you. One is quick.")).toBeVisible();
    const [row] = await links("Waiting on you");
    expect(row?.to).toBe("#/designs/D-0002");
    expect(row?.says).toContain("Low risk");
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
          aDesign({ id: "D-0008", stuck: { kind: "stopped", reason: "It failed twice." } }),
        ],
      }),
    });
    expect(await screen.findByText("Nothing needs your decision right now.")).toBeVisible();
    const [message, goLive, stopped] = await links("Waiting on you");
    expect(message?.to).toBe("#/designs/D-0006/messages/m-2");
    expect(message?.says).toContain("Is that enough?");
    expect(message?.says.length).toBeLessThan(200);
    expect(goLive?.to).toBe("#/go-live/D-7");
    expect(screen.getByText("One design is waiting on you.")).toBeVisible();
    expect(stopped?.says).toContain("It failed twice.");
  });

  it("asks a reviewer for a review, and tells the approver what one said", async () => {
    const said = [{ by: "Noah Williams", result: "send-back" as const }];
    const draft = toSign().draft && { ...toSign().draft, recommended: said };
    open(ALEX, { namedArchitect: work({ toSign: [toSign({ draft } as Partial<ToSign>)] }) });
    const next = await screen.findByRole("region", { name: "Your next decision" });
    expect(next).toHaveTextContent("Noah Williams recommends sending it back");
    cleanup();
    open(someone("reviewer"), { namedArchitect: work({ toSign: [toSign()] }) });
    const first = await screen.findByRole("region", { name: "Your next review" });
    expect(within(first).getByRole("link", { name: "Open the review" })).toBeVisible();
    expect(screen.queryByText("Dates you set")).toBeNull();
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
    expect(screen.queryByRole("region", { name: "Your next decision" })).toBeNull();
    expect(screen.queryByText("Dates you set")).toBeNull();
    expect(screen.queryByRole("link", { name: "See all reviews" })).toBeNull();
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
            { id: "D-1", name: "One" },
            { id: "D-2", name: "Two" },
          ],
        },
      }),
    });
    const dates = await links("Dates you set");
    expect(dates.map((each) => each.to)).toEqual(["#/decisions/E-0001", "#/decisions/conditions"]);
    expect(dates[0]?.says).toContain("Late, was due 4 Jan 2027");
    expect(screen.getByRole("region", { name: "Desk noticed" })).toHaveTextContent(
      "Two designs in the last 90 days missed the same standard, Untrusted words.",
    );
  });

  it("shows the server's reason when it can't load", async () => {
    at("home");
    openApp(ALEX, { home: { get: () => Promise.reject(new Error("down")) } });
    expect(await screen.findByRole("alert")).toBeVisible();
  });
});
