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
        anAgent("cost-planner", "Cost planner", null),
      ],
    };
    open("agents", [...theTeams().slice(0, 2), planners]);
    const design = await screen.findByRole("region", { name: "How a design is reviewed" });
    const plan = screen.getByRole("region", { name: "How every system is planned" });
    expect(within(plan).getAllByRole("link")).toHaveLength(2);
    expect(plan).toHaveTextContent(/Asks for a plan.*Lead planner.*Cost planner/);
    expect(within(design).queryByRole("link", { name: /planner/ })).toBeNull();
  });

  it("keeps a place for an agent that's planned, with nothing to open", async () => {
    const [architecture] = theTeams();
    const analysts: AgentTeam = {
      ...{ id: "assurance", name: "Assurance Team", does: "Tests it", state: "on" },
      agents: [
        anAgent("lead-analyst", "Lead analyst", null),
        anAgent("compliance-analyst", "Compliance analyst", null),
      ],
    };
    open("agents", architecture ? [architecture, analysts] : []);
    const built = await screen.findByRole("region", { name: "How a built system is tested" });
    expect(built).toHaveTextContent("Risk analystChecks the third-party suppliers.Planned");
    expect(within(built).getAllByRole("link")).toHaveLength(2);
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

  it("keeps an agent's instructions from anyone but an administrator, and shows its last run", async () => {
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
    expect(panel).toHaveTextContent("Only an administrator can read these.");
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
    expect(domain).toHaveTextContent("Not metEvaluated as version 1.0.9Fell since 1.0.0");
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

  it("lists each version in use, with the ones before it folded", async () => {
    open("agents/versions");
    const chief = await row(/^Chief reviewer/);
    expect(chief).toHaveTextContent("v1.1.0Fewer false alarms.1 earlier version");
    expect(within(chief).getByText("The first version.")).not.toBeVisible();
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
    expect(second).toHaveTextContent("No callsUS$0.00");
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
