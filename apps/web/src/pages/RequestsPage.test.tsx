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
/** Each card's link and its words, under one heading. */
const cards = async (name: string) =>
  within(await screen.findByRole("region", { name }))
    .getAllByRole("article")
    .map((each) => [within(each).getAllByRole("link")[0]?.getAttribute("href"), each.textContent]);
const task = { from: "Intake check", since: "2026-12-20T01:00:00.000Z", days: 3 };
const diagram = {
  ...task,
  kind: "add-parts" as const,
  design: { id: noDiagram.id, name: noDiagram.name },
  title: "Add a diagram",
  detail: "The review can't start without it.",
};
const answer = {
  ...task,
  kind: "open-findings" as const,
  design: { id: "D-0001", name: "Claim photo reader" },
  title: "Address open findings",
  detail: "",
};

it("shows where each design stands, with what needs the team first", async () => {
  open({
    waiting: [diagram, answer],
    designs: [running, aDesign({ version: 2, toAnswer: 2 }), noDiagram, signed],
  });
  // The steps, the status and what to do all say it's this person's turn.
  expect(await cards("Needs you")).toEqual([
    [
      "#/requests/D-0001",
      expect.stringMatching(
        /D-0001 · Version 2.*AI review, done.*Your response, now.*Human decision, not started.*2 findings require your response/,
      ),
    ],
    ["#/requests/D-0003", expect.stringMatching(/Information needed.*Add a diagram/)],
  ]);
  expect(await cards("With the AI reviewers or your human reviewer")).toEqual([
    ["#/requests/D-0002", expect.stringMatching(/AI review in progress.*AI review, now/)],
  ]);
  expect(await cards("Finished")).toEqual([
    ["#/requests/D-0004", expect.stringMatching(/Policy wording search.*Approved/)],
  ]);
  // The menu counts the same ones.
  expect(await screen.findByRole("link", { name: /^Designs.*2 need you/ })).toBeVisible();
});

it("uploads a design, from an empty list too", async () => {
  const user = open({ waiting: [], designs: [] });
  expect(await screen.findByRole("heading", { name: "No designs yet" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Upload solution design" }));
  expect(screen.getByRole("dialog", { name: "Upload solution design" })).toBeVisible();
});

it("offers the draft they already have when the same design is uploaded", async () => {
  const user = open({ waiting: [], designs: [] }, [aDraftRow()]);
  await user.click(await screen.findByRole("button", { name: "Upload solution design" }));
  await user.upload(
    screen.getByLabelText("Solution design"),
    new File(["# Triage"], "SD AML alert triage v2.md"),
  );
  expect(await screen.findByRole("link", { name: "Open that draft" })).toHaveAttribute(
    "href",
    "#/requester/draft/a",
  );
});

it("searches, picks a status, sorts and lists what they have", async () => {
  const user = open({ waiting: [answer], designs: [aDesign({ toAnswer: 1 }), signed] }, [
    aDraftRow({ toResolve: 3, of: "D-0001" }),
    aDraftRow({ id: "b", name: "", left: 1 }),
    aDraftRow({ id: "c", name: "Case notes" }),
  ]);
  expect(await cards("Drafts")).toEqual([
    ["#/requester/draft/a", expect.stringMatching(/3 findings to addressD-0001 · Next version/)],
    ["#/requester/draft/b", expect.stringMatching(/^Untitled solution1 section remaining/)],
    ["#/requester/draft/c", expect.stringMatching(/^Case notesReady to submit/)],
  ]);
  // The next version is started already, so that's the way on.
  expect(screen.getByRole("link", { name: /^Continue your draft of/ })).toHaveAttribute(
    "href",
    "#/requester/draft/a",
  );
  await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "Approved (1)");
  expect(screen.queryByRole("region", { name: "Drafts" })).toBeNull();
  expect(await cards("Finished")).toHaveLength(1);
  await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "All statuses (5)");
  await user.click(screen.getByRole("button", { name: "List" }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "Submission date");
  expect(await cards("Last submitted first")).toHaveLength(5);
  await user.type(screen.getByRole("searchbox", { name: "Search designs" }), "policy");
  expect(await cards("Last submitted first")).toHaveLength(1);
  window.localStorage.clear();
});
