import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import type { DraftRow, Home } from "../api";
import { aDesign, aHome, noDiagram, running, signed } from "../test-utils/designs";
import { aDraftRow } from "../test-utils/drafts";
import { at, openApp, someone } from "../test-utils/open";

function open(projectTeam: Home["projectTeam"], drafts: DraftRow[] = []) {
  at("requests");
  openApp(someone("project_team"), {
    home: { get: () => Promise.resolve(aHome({ projectTeam })) },
    drafts: { list: () => Promise.resolve(drafts) },
  });
  return userEvent.setup();
}
const cards = async (name: string) =>
  within(await screen.findByRole("list", { name }))
    .getAllByRole("link")
    .map((each) => [each.getAttribute("href"), each.textContent]);

it("shows where each design is up to, with what needs the team first", async () => {
  const task = { from: "Intake check", since: "2026-12-20T01:00:00.000Z", days: 3 };
  open({
    waiting: [
      {
        ...task,
        kind: "add-parts",
        design: { id: noDiagram.id, name: noDiagram.name },
        title: "Add a diagram",
        detail: "The review can't start without it.",
      },
    ],
    designs: [running, aDesign({ version: 2 }), noDiagram, signed],
  });
  expect(await cards("In progress")).toEqual([
    ["#/requests/D-0003", expect.stringMatching(/Stopped at intake.*Add a diagram/)],
    ["#/requests/D-0002", expect.stringMatching(/Live.*Two AI reviewers are reading it/)],
    ["#/requests/D-0001", expect.stringMatching(/version 2.*Waiting to be signed/)],
  ]);
  expect(await cards("Signed")).toEqual([
    ["#/requests/D-0004", expect.stringContaining("Policy wording search")],
  ]);
  expect(screen.getByRole("heading", { name: "Designs" })).toBeVisible();
});

it("uploads a design, from an empty list too", async () => {
  const user = open({ waiting: [], designs: [] });
  expect(await screen.findByRole("heading", { name: "No designs yet" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Upload solution design" }));
  expect(screen.getByRole("dialog", { name: "Upload solution design" })).toBeVisible();
});

it("shows what isn't sent yet, and filters by name or where it's up to", async () => {
  const user = open({ waiting: [], designs: [aDesign(), signed] }, [
    aDraftRow({ toResolve: 3, next: true }),
    aDraftRow({ id: "b", name: "", left: 1 }),
    aDraftRow({ id: "c", name: "Case notes" }),
  ]);
  expect(await cards("Drafts")).toEqual([
    ["#/requester/draft/a", expect.stringMatching(/^AML alert triage3 to resolveNext version/)],
    ["#/requester/draft/b", expect.stringMatching(/^Untitled solution1 section to go/)],
    ["#/requester/draft/c", expect.stringMatching(/^Case notesReady to submit/)],
  ]);
  await user.type(screen.getByRole("searchbox", { name: "Filter your designs" }), "policy");
  expect(screen.queryByRole("list", { name: "Drafts" })).toBeNull();
  expect(await cards("Signed")).toHaveLength(1);
  expect(screen.getByText('1 of your designs match "policy"')).toBeInTheDocument();
});
