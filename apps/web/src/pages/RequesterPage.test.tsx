import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Home, TeamTask } from "../api";
import { aDesign, aHome, noDiagram, received, signed } from "../test-utils/designs";
import { at, openApp, someone } from "../test-utils/open";

const TOM = someone("project_team");
const task: TeamTask = {
  kind: "add-parts",
  design: { id: "D-0003", name: "Member website move" },
  title: "Add a diagram",
  detail: "The review can't start without it.",
  from: "Intake check",
  since: "2026-12-20T01:00:00.000Z",
  days: 3,
};
function open(projectTeam: Home["projectTeam"], me = TOM) {
  at("requester");
  const get = vi.fn(() => Promise.resolve(aHome({ projectTeam })));
  const submit = vi.fn(() => Promise.resolve(received()));
  openApp(me, { home: { get }, designs: { submit } });
  return { get, submit, user: userEvent.setup() };
}

it("says what's next, and has three cards", async () => {
  open({ waiting: [task], designs: [aDesign(), noDiagram, signed] });
  const next = await screen.findByRole("link", { name: /^Add a diagram/ });
  expect(next).toHaveAttribute("href", "#/requests/D-0003");
  const cards = screen.getAllByRole("link", { name: /^(Designs|Needs you|Signed).+/ });
  expect(cards.map((each) => [each.getAttribute("href"), each.textContent])).toEqual([
    ["#/requests", expect.stringContaining("2 in progress")],
    ["#/requests", "Needs you1 thingOn 1 design"],
    ["#/requests/D-0004", "Signed1 designPolicy wording search"],
  ]);
});

it("starts a request from its one main button, or from files dropped in", async () => {
  const { get, submit, user } = open({ waiting: [], designs: [] });
  expect(screen.queryByText("At a glance")).toBeNull();
  await user.click(screen.getByRole("button", { name: "New request" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  const file = new File(["# Roster"], "clinic-roster.md");
  const box = screen.getByRole("textbox");
  fireEvent.drop(box, { dataTransfer: { files: [file] } });
  const form = within(await screen.findByRole("dialog", { name: "New request" }));
  await user.click(form.getByRole("button", { name: "Send it in" }));
  expect(await screen.findByRole("dialog", { name: "Your design is in" })).toBeVisible();
  expect(submit).toHaveBeenCalledWith(
    { name: "Clinic roster", team: "claims", aiSystem: false },
    { files: [file] },
  );
  expect(get).toHaveBeenCalledTimes(2);
});

it("asks the desk an idea, and tells someone on no team who can help", async () => {
  const { user } = open({ waiting: [], designs: [] }, { ...TOM, teams: [] });
  expect(screen.getByText(/You're not on a project team yet/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "What should a design have in it?" }));
  expect(await screen.findByRole("complementary", { name: "Ask the desk" })).toBeVisible();
});
