import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { type AgentDetails, type AgentTeam, ApiError, type Score } from "../api";
import { at, openApp, someone } from "../test-utils/open";
import { aScore } from "../test-utils/rules-and-models";

const agent = (name: string, title: string, score: Score | null): AgentDetails => ({
  ...{ name, title, does: `What the ${name} does.`, version: "1.1.0", score },
  released: { on: "2026-12-23", why: "Fewer false alarms." },
  earlier: [{ version: "1.0.0", on: "2026-12-01", why: "The first version." }],
  model: { id: "a-model", name: "A model" },
});
const teams = (over: Partial<AgentTeam> = {}): AgentTeam[] => [
  {
    ...{ id: "architecture", name: "Architecture Team", does: "Reviews the design", state: "on" },
    agents: [
      agent("chief-architect", "Chief architect", aScore()),
      agent("security-architect", "Security architect", null),
      agent(
        "domain-architect",
        "Domain architect",
        aScore({
          found: { got: 17, of: 20, percent: 85 },
          passes: false,
          misses: ["Serious problems found: 85%, and it needs at least 9 in 10."],
          last: {
            version: "1.0.0",
            scoredOn: "2026-12-01",
            drops: ["Serious problems found: 85%, down from 95%."],
          },
        }),
      ),
    ],
    ...over,
  },
  {
    ...{ id: "assurance", name: "Assurance Team", does: "Tests it", state: "off", agents: [] },
  },
  {
    ...{ id: "portfolio", name: "Portfolio Team", does: "Plans", state: "not-built", agents: [] },
  },
];
const open = (path = "agents", me = someone("named_architect"), list = teams()) => {
  at(path);
  return {
    user: userEvent.setup(),
    ...openApp(me, { agents: { teams: () => Promise.resolve(list) } }),
  };
};

describe("Agents", () => {
  it("shows each agent's version, model and score, and makes up no figure", async () => {
    open();
    const row = (name: RegExp) => screen.findByRole("link", { name });
    expect(await row(/Chief architect/)).toHaveTextContent("A model1.1.095% of problems found");
    const security = await row(/Security architect/);
    expect(security).toHaveTextContent("Not scored yet");
    expect(security).not.toHaveTextContent("%");
    const domain = await row(/Domain architect/);
    expect(within(domain).getByText("Misses a pass mark")).toBeVisible();
    expect(within(domain).getByText("Fell since 1.0.0")).toBeVisible();
    expect(screen.getByText("Not built yet")).toBeVisible();
    expect(screen.getByText("Switched off")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
  });

  it("opens one agent: what fell, every measure, and why each version was released", async () => {
    const { user } = open();
    await user.click(await screen.findByRole("link", { name: /Domain architect/ }));
    const panel = await screen.findByRole("dialog", { name: "Domain architect" });
    expect(panel).toHaveTextContent("Serious problems found: 85%, down from 95%.");
    expect(panel).toHaveTextContent("it needs at least 9 in 10");
    expect(panel).toHaveTextContent("85%, 17 of 20 that were there");
    expect(panel).toHaveTextContent("Nothing to measure");
    const versions = within(panel).getByRole("list", { name: "Versions, newest first" });
    const [now, before] = within(versions).getAllByRole("listitem");
    expect(now).toHaveTextContent("1.1.0In use23 Dec 2026Fewer false alarms.");
    expect(before).toHaveTextContent("1.0.01 Dec 2026The first version.");
    await user.keyboard("{Escape}");
    expect(window.location.hash).toBe("#/agents");
  });

  it("opens an unscored agent, and one scored as an earlier patch", async () => {
    const { unmount } = open("agents/security-architect");
    expect(await screen.findByRole("dialog")).toHaveTextContent("Not scored yet on A model.");
    unmount();
    open("agents/chief-architect");
    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveTextContent("Scored as version 1.0.9.");
    expect(panel).toHaveTextContent("There's no earlier score to compare it with.");
  });

  it("points an administrator to the switch, and says why go-live agents have no score", async () => {
    const { unmount } = open("agents", someone("administrator"));
    expect(await screen.findByRole("link", { name: "Settings", current: false })).toBeVisible();
    unmount();
    open("agents", someone("administrator"), [
      { ...(teams()[1] as AgentTeam), state: "on", agents: [agent("fixer", "Fixer", null)] },
    ]);
    expect(await screen.findByText(/only cover design reviews for now/)).toBeVisible();
  });

  it("says when there's no such agent, or they won't load", async () => {
    const { unmount } = open("agents/nobody");
    expect(await screen.findByRole("alert")).toHaveTextContent("no agent called nobody");
    unmount();
    openApp(someone("named_architect"), {
      agents: { teams: () => Promise.reject(new ApiError(500, "It's down.")) },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("It's down.");
  });
});
