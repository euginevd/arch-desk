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
    expect(await aside("Chief architect")).toHaveTextContent("95%of serious problems found");
    expect(screen.queryByText(/Portfolio|Assurance/)).toBeNull();
  });

  it("shows the Assurance Team's analysts on their own, not under the chief architect", async () => {
    const teams = theTeams().map((team) =>
      team.id === "assurance"
        ? {
            ...team,
            state: "on" as const,
            agents: [
              anAgent("lead-analyst", "Lead analyst", null),
              anAgent("test-analyst", "Test analyst", null),
            ],
          }
        : team,
    );
    open("agents", teams);
    const later = (await screen.findByText(/^Assurance Team/)).parentElement as HTMLElement;
    const names = within(later).getAllByRole("link");
    expect(names).toHaveLength(2);
    expect(names[0]).toHaveTextContent("Lead analyst");
    expect(names[0]).toHaveTextContent("Not scored");
    expect(within(later).queryByText("Security architect")).toBeNull();
    expect(screen.queryByText(/Risk analyst/)).toBeNull();
  });

  it("opens one agent: what fell, every measure, its limits, and why each version was released", async () => {
    const { user } = open("agents/chief-architect");
    expect(await aside("Chief architect")).toHaveTextContent("Scored as version 1.0.9.");
    await user.click(screen.getByRole("link", { name: /^Domain architect/ }));
    const panel = await aside("Domain architect");
    expect(panel).toHaveTextContent("Serious problems found: 85%, down from 95%.");
    expect(panel).toHaveTextContent("it needs at least 9 in 10");
    expect(panel).toHaveTextContent("85%, 17 of 20 that were there");
    expect(panel).toHaveTextContent("Nothing to measure");
    expect(panel).toHaveTextContent("No tools. It only reads what it's handed.");
    expect(panel).toHaveTextContent("4 steps, 5 minutes or 90,000 tokens");
    expect(panel).toHaveTextContent("Map trust boundaries");
    expect(panel).toHaveTextContent("You review designs.");
    const versions = within(panel).getByRole("list", { name: "Versions, newest first" });
    const [now, before] = within(versions).getAllByRole("listitem");
    expect(now).toHaveTextContent("v1.1.0In use23 Dec 2026Fewer false alarms.");
    expect(before).toHaveTextContent("v1.0.01 Dec 2026The first version.");
  });

  it("makes up no score for an agent that has none", async () => {
    open("agents/security-architect");
    const panel = await aside("Security architect");
    expect(panel).toHaveTextContent("Not scored yet on A model.");
    expect(panel).not.toHaveTextContent("%");
  });

  it("compares every agent's scores", async () => {
    const { user } = open();
    await user.click(await screen.findByRole("tab", { name: "Scores" }));
    expect(window.location.hash).toBe("#/agents/scores");
    expect(await row(/^Chief architect/)).toHaveTextContent("Passes");
    const domain = await row(/^Domain architect/);
    expect(domain).toHaveTextContent("85%17 of 20");
    expect(domain).toHaveTextContent("Misses itFell since 1.0.0");
    expect(await row(/^Security architect/)).toHaveTextContent("Not scored yet on A model.");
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
    const chief = await row(/^Chief architect/);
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
    expect(first).toHaveTextContent("Domain architect2 callsUS$3.00");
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
