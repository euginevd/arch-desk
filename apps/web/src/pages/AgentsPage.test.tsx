import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { type AgentTeam, ApiError } from "../api";
import { anAgent, theTeams } from "../test-utils/agents";
import { at, openApp, someone } from "../test-utils/open";
import { aBudget } from "../test-utils/rules-and-models";

const JORDAN = someone("administrator");
const open = (path = "agents", list = theTeams(), budget = aBudget()) => {
  at(path);
  return {
    user: userEvent.setup(),
    ...openApp(JORDAN, {
      agents: { teams: () => Promise.resolve(list) },
      models: { budget: () => Promise.resolve(budget) },
    }),
  };
};
const aside = (name: string) => screen.findByRole("region", { name });
const row = async (name: RegExp) =>
  within(await screen.findByRole("table")).findByRole("row", { name });

describe("Agents", () => {
  it("shows the built agents with the first one open, and nothing for a team that isn't built", async () => {
    open();
    expect(await aside("Chief reviewer")).toHaveTextContent(
      "High-severity finding recall95%19 of 20 known problems found",
    );
    expect(screen.queryByText(/Portfolio|Assurance/)).toBeNull();
  });

  it("gives a team that's switched on its own picture, with its lead first", async () => {
    const planners: AgentTeam = {
      ...{ id: "portfolio", name: "Portfolio Team", does: "Plans", state: "on" },
      agents: [
        anAgent("lead-planner", "Lead planner", null),
        anAgent("portfolio-planner", "Portfolio planner", null),
      ],
    };
    const { user } = open("agents", [...theTeams().slice(0, 2), planners]);
    const design = await screen.findByRole("region", { name: "How a design is reviewed" });
    expect(within(design).queryByRole("link", { name: /planner/ })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Portfolio Team" }));
    const plan = screen.getByRole("region", { name: "How every system is planned" });
    expect(within(plan).getAllByRole("link")).toHaveLength(2);
    expect(plan).toHaveTextContent(/Asks for a plan.*Lead planner.*Portfolio planner/);
    expect(await aside("Lead planner")).toBeVisible();
  });

  it("draws the test analyst with the rest of Assurance Team", async () => {
    const [architecture] = theTeams();
    const analysts: AgentTeam = {
      ...{ id: "assurance", name: "Assurance Team", does: "Tests it", state: "on" },
      agents: [
        anAgent("lead-analyst", "Lead analyst", null),
        anAgent("test-analyst", "Test analyst", null),
      ],
    };
    const { user } = open("agents", architecture ? [architecture, analysts] : []);
    await user.click(await screen.findByRole("tab", { name: "Assurance Team" }));
    const built = await screen.findByRole("region", { name: "How a built system is tested" });
    expect(within(built).getAllByRole("link")).toHaveLength(2);
    expect(within(built).getByRole("link", { name: /^Test analyst/ })).toBeVisible();
  });

  it("opens one agent: what fell, every measure, its limits, and why each version was released", async () => {
    const { user } = open("agents/chief-architect");
    expect(await aside("Chief reviewer")).toHaveTextContent(
      "1.0.9. 1.1.0 reviews designs the same way",
    );
    await user.click(screen.getByRole("link", { name: /^Domain reviewer/ }));
    const panel = await aside("Domain reviewer");
    expect(panel).toHaveTextContent("Serious problems found: 85%, down from 95%.");
    expect(panel).toHaveTextContent("it needs at least 9 in 10");
    expect(panel).toHaveTextContent("85%, 17 of 20 that were there");
    expect(panel).toHaveTextContent("Nothing to measure");
    expect(panel).toHaveTextContent("No tools. It only reads what it's handed.");
    expect(panel).toHaveTextContent("Tokens in one run90,000");
    expect(panel).toHaveTextContent("Map trust boundaries");
    expect(panel).toHaveTextContent("You review designs.");
    const versions = within(panel).getByRole("list", { name: "Versions, newest first" });
    const [now, before] = within(versions).getAllByRole("listitem");
    expect(now).toHaveTextContent("v1.1.0In use23 Dec 2026Fewer false alarms.");
    expect(before).toHaveTextContent("v1.0.01 Dec 2026The first version.");
  });

  it("keeps an agent's instructions from anyone but an admin, and shows its last run", async () => {
    const [team, ...rest] = theTeams();
    const chief = anAgent("chief-architect", "Chief reviewer", null);
    const agents = [
      {
        ...chief,
        made: chief.made && { ...chief.made, persona: null },
        ran: {
          ...{ at: "2026-12-23T01:00:00Z", design: "D-0006", designVersion: 2 },
          ...{ version: "1.1.0", model: "Built-in rule checks", standards: 2 },
        },
      },
    ];
    open("agents/chief-architect", team ? [{ ...team, agents }, ...rest] : []);
    const panel = await aside("Chief reviewer");
    expect(panel).toHaveTextContent("Only an admin can read these.");
    expect(panel).toHaveTextContent("Answered byBuilt-in rule checksReviewD-0006 version 2");
    expect(panel).toHaveTextContent("EvaluationNone for what answered");
  });

  it("makes up no score for an agent that has none", async () => {
    open("agents/security-architect");
    const panel = await aside("Security reviewer");
    expect(panel).toHaveTextContent("Not evaluated");
    expect(panel).not.toHaveTextContent("%");
  });

  it("compares every agent's scores", async () => {
    open("agents/scores");
    expect(await row(/^Chief reviewer/)).toHaveTextContent("Met");
    const domain = await row(/^Domain reviewer/);
    expect(domain).toHaveTextContent("85%17 of 20");
    expect(domain).toHaveTextContent("Not met Fell since 1.0.0Evaluated as version 1.0.9");
    expect(await row(/^Security reviewer/)).toHaveTextContent("Not evaluated yet on A model.");
  });

  it("says why the desk assistant has no score", async () => {
    const desk: AgentTeam = {
      ...{ id: "desk", name: "Ask the desk", does: "Answers", state: "on" },
      agents: [anAgent("desk-assistant", "Desk assistant", null)],
    };
    open("agents/scores", [...theTeams(), desk]);
    expect(await row(/^Desk assistant/)).toHaveTextContent("for the five who review designs");
  });

  it("opens the agents, with their versions, at the old address for versions", async () => {
    open("agents/versions");
    expect(await screen.findByRole("link", { name: /^Chief reviewer/ })).toHaveTextContent(
      "Version 1.1.0",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows what reviewers marked wrong, with a share only once there's enough", async () => {
    const [team, ...rest] = theTeams();
    const agents = [
      { ...anAgent("chief-architect", "Chief reviewer", null), marks: { right: 9, wrong: 3 } },
      {
        ...anAgent("security-architect", "Security reviewer", null),
        marks: { right: 1, wrong: 1 },
      },
    ];
    open("agents/scores", team ? [{ ...team, agents }, ...rest] : []);
    expect(await row(/^Chief reviewer/)).toHaveTextContent("25%3 of 12 marked");
    expect(await row(/^Security reviewer/)).toHaveTextContent("Not enough yet1 of 2 marked");
  });

  it("shows what a review costs, or that none has finished", async () => {
    const { unmount } = open("agents/cost");
    expect(await screen.findByText("Cost per review")).toBeVisible();
    expect(screen.getByText("No review has finished on an AI model this month")).toBeVisible();
    unmount();
    const reviews = { count: 14, averageUsd: 0.21, mostUsd: 0.44 };
    open("agents/cost", theTeams(), aBudget({ reviews }));
    expect(await screen.findByText("US$0.21")).toBeVisible();
    expect(screen.getByText("Average of 14 this month. The dearest was US$0.44")).toBeVisible();
  });

  it("shows what each agent has spent this month", async () => {
    open(
      "agents/cost",
      theTeams(),
      aBudget({
        ...{ monthlyUsd: 50, spentUsd: 3, spentOn: { review: 3 }, state: "ok" },
        spentBy: [{ agent: "domain-architect", usd: 3, calls: 2, tokens: 900 }],
      }),
    );
    const list = await screen.findByRole("list", { name: "Spend by agent" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Domain reviewer2 callsUS$3.00");
    // The rest are folded onto one line.
    expect(second).toBeUndefined();
    expect(screen.getByText(/with no calls$/)).toBeVisible();
  });

  it("says when there's no such agent, or they won't load", async () => {
    const { unmount } = open("agents/nobody");
    expect(await screen.findByRole("alert")).toHaveTextContent("no agent called nobody");
    unmount();
    openApp(JORDAN, {
      agents: { teams: () => Promise.reject(new ApiError(500, "It's down.")) },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});

it("shows the one model that suits every AI reviewer, and the results that decide it", async () => {
  const result = (over: object) => ({
    ...{ name: "chief-architect", title: "Chief reviewer", lead: true },
    ...{ serious: { got: 9, of: 9 }, followed: { got: 0, of: 1 } },
    ...{ falseAlarms: { got: 1, of: 50 }, clears: true },
    ...over,
  });
  const model = (id: string, name: string, usdPerReview: number, over: object) => ({
    ...{
      id,
      name,
      usdPerReview,
      recommended: id === "b",
      cleanApproved: { got: 7, of: 8 },
      agents: [result(over)],
    },
  });
  at("agents/models");
  openApp(JORDAN, {
    agents: {
      teams: () => Promise.resolve(theTeams()),
      comparison: () =>
        Promise.resolve({
          ...{ testedOn: "2026-12-25", designs: 22, clean: 8, problems: 47, rules: 54 },
          ...{ bar: { serious: 0.9, falseAlarms: 0.1 }, limits: ["It's a small test."] },
          models: [
            model("a", "Small", 0.03, { falseAlarms: { got: 10, of: 50 }, clears: false }),
            model("b", "Middle", 0.39, {}),
            model("c", "Large", 0.62, {}),
          ],
        }),
    },
  });
  expect(
    await screen.findByRole("heading", { name: "Middle for every AI reviewer" }),
  ).toBeVisible();
  const results = within(screen.getByRole("table", { name: /^False alarms/ }));
  expect(results.getByRole("columnheader", { name: /Middle.*our pick/ })).toBeVisible();
  const chief = results.getByRole("row", { name: /^Chief reviewer/ });
  expect(chief).toHaveTextContent("Chief reviewer20%, too many2%2%");
});
