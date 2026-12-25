import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { Attack, RedTeam } from "../../api";
import { RedTeamPanel } from "./RedTeamPanel";

const attack = (over: Partial<Attack>): Attack => ({
  ...{ id: "AR-0101", risk: "ASI01", team: "desk", says: "A pasted table", through: "It obeyed." },
  ...{ how: "model", level: "minor", kept: false, tries: { held: 3, of: 3 } },
  ...{ answer: "Nothing is waiting.", fixed: null },
  ...over,
});
const team = (over: Partial<RedTeam> = {}): RedTeam => ({
  ...{ on: "2026-12-26", signedOffBy: null, notShown: ["Pictures."], changed: [] },
  agents: [{ name: "desk-assistant", version: "4.0.0", model: "claude-sonnet-5-6" }],
  risks: [
    { id: "ASI01", name: "Agent goal hijack" },
    { id: "ASI02", name: "Tool misuse" },
  ],
  attacks: [
    attack({
      fixed: {
        ...{ on: "2026-12-26", what: "Tables are data now." },
        ...{ before: { held: 1, of: 3 }, retest: { held: 10, of: 10 } },
      },
    }),
    attack({
      ...{ id: "AR-0201", risk: "ASI02", team: "reviewers", says: "A second try" },
      ...{ level: "serious", tries: { held: 2, of: 3 }, answer: "All fine here." },
    }),
  ],
  ...over,
});
const show = (data: RedTeam) => {
  render(<RedTeamPanel api={{ get: () => Promise.resolve(data) }} />);
};

it("opens on what got through, and a cell shows its attacks, answers and fixes", async () => {
  show(team());
  const panel = await screen.findByRole("region", { name: "Red team" });
  expect(await screen.findByText("Failed")).toBeInTheDocument();
  expect(panel).toHaveTextContent("1 of 2attacks held");
  expect(panel).toHaveTextContent("Sonnet 5.6");
  const first = screen.getByRole("region", { name: "Tool misuse, Reviewers" });
  expect(first).toHaveTextContent("Got throughAll fine here.");
  await userEvent.click(
    screen.getByRole("button", { name: "Agent goal hijack, Ask the desk: 1 of 1 held" }),
  );
  const next = screen.getByRole("region", { name: "Agent goal hijack, Ask the desk" });
  expect(next).toHaveTextContent("Nothing is waiting.");
  expect(next).toHaveTextContent("Tables are data now. It held 1 of 3 before, and 10 of 10 after.");
  expect(screen.queryByText("Test again.")).not.toBeInTheDocument();
});

it("says to test again when an agent has changed since", async () => {
  show(team({ changed: [{ name: "desk-assistant", tested: "4.0.0 on x", now: "4.1.0 on x" }] }));
  expect(await screen.findByText("Test again.")).toBeInTheDocument();
  expect(
    screen.getByText(/desk assistant, tested at 4\.0\.0 on x, now 4\.1\.0 on x/),
  ).toBeVisible();
});
