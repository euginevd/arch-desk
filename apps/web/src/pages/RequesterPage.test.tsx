import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Asked, DraftRow, Home, TeamTask } from "../api";
import { aDesign, aHome, noDiagram, running, signed } from "../test-utils/designs";
import { aDraft, aDraftRow, anAsk, templates } from "../test-utils/drafts";
import { at, openApp, someone } from "../test-utils/open";

const SAM = someone("project_team");
const task: TeamTask = {
  kind: "add-parts",
  design: { id: "D-0003", name: "Member website move" },
  title: "Add a diagram",
  detail: "The review can't start without it.",
  from: "Intake check",
  since: "2026-12-20T01:00:00.000Z",
  days: 3,
};
function open(
  projectTeam: Home["projectTeam"] = { waiting: [], designs: [] },
  {
    me = SAM,
    drafts = [],
    asks = [],
  }: { me?: typeof SAM; drafts?: DraftRow[]; asks?: Asked[] } = {},
) {
  at("requester");
  const start = vi.fn(() => Promise.resolve(aDraft()));
  const answer = vi.fn(() => Promise.resolve());
  openApp(me, {
    home: { get: () => Promise.resolve(aHome({ projectTeam })) },
    drafts: {
      list: () => Promise.resolve(drafts),
      asks: () => Promise.resolve(answer.mock.calls.length ? [] : asks),
      open: () => Promise.resolve(aDraft()),
      start,
      answer,
    },
    templates: { list: () => Promise.resolve(templates) },
  });
  return { start, answer, user: userEvent.setup() };
}

it("says what's waiting on them, then their latest three", async () => {
  open(
    { waiting: [task], designs: [aDesign(), running, noDiagram, signed] },
    { drafts: [aDraftRow({ left: 2, at: "2027-01-01T00:00:00.000Z" })] },
  );
  const next = await screen.findByRole("link", {
    name: /^Information needed · D-0003 · Version 1/,
  });
  expect(next).toHaveAttribute("href", "#/requests/D-0003");
  const rows = within(await screen.findByRole("list", { name: "Your solution designs" }));
  const links = rows.getAllByRole("link").map((each) => each.getAttribute("href"));
  // The one that's waiting is said above, so it isn't here again.
  expect(links).toHaveLength(3);
  expect(links[0]).toBe("#/requester/draft/a");
  expect(links).not.toContain("#/requests/D-0003");
});

it("uploads a design by its button, or from files dropped in", async () => {
  const { start, user } = open();
  await user.click(screen.getByRole("button", { name: "Upload solution design" }));
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  const file = new File(["# Triage"], "SD aml-alert-triage v2.md");
  fireEvent.drop(screen.getByRole("textbox"), { dataTransfer: { files: [file] } });
  // There's nothing to press: the check starts by itself, once.
  await waitFor(() => {
    expect(start).toHaveBeenCalledWith({ files: [file], name: "Aml alert triage" });
  });
  expect(start).toHaveBeenCalledOnce();
  await waitFor(() => {
    expect(window.location.hash).toBe("#/requester/draft/a");
  });
});

it("starts a draft from its button, or when that's what they typed", async () => {
  const { start, user } = open();
  const said = "Draft a solution design for AML agents that sort alerts";
  await user.type(screen.getByRole("textbox"), `${said}{Enter}`);
  expect(start).toHaveBeenCalledWith({ said });
  expect(await screen.findByRole("region", { name: "Draft it with the desk" })).toBeVisible();
});

it("answers a teammate's question on Home", async () => {
  const { answer, user } = open(undefined, { asks: [anAsk] });
  await user.type(await screen.findByLabelText("Answer Casey Morgan"), "Head of risk");
  await user.click(screen.getByRole("button", { name: "Send it back" }));
  expect(answer).toHaveBeenCalledWith("q1", "Head of risk");
  await waitFor(() => {
    expect(screen.queryByText(anAsk.question)).toBeNull();
  });
});

it("has the templates to download, and the prompt to copy only while it's allowed", async () => {
  const { user } = open();
  const word = await screen.findByRole("link", { name: "Solution design as Word" });
  expect(word).toHaveAttribute("href", "/api/work/templates/solution-design/word");
  const copy = screen.getAllByRole("button", { name: "Copy prompt for your approved AI tool" });
  expect(copy).toHaveLength(1);
  await user.click(copy[0] as HTMLElement);
  expect(await screen.findByText("Copied. Paste it into your approved AI tool")).toBeVisible();
  expect(await navigator.clipboard.readText()).toBe("Write it.");
});

it("asks the desk an idea, and tells someone on no team who can help", async () => {
  const { user } = open(undefined, { me: { ...SAM, teams: [] } });
  expect(screen.getByText(/You're not on a project team yet/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "What's our standard for cloud hosting?" }));
  expect(await screen.findByRole("complementary", { name: "Ask the desk" })).toBeVisible();
});

it("says when a condition of an approval needs evidence, and opens the design to add it", async () => {
  const design = { ...signed, id: "D-0001", name: "Lending policy search" };
  const owed: TeamTask = {
    ...task,
    ...{ kind: "condition", design: { id: design.id, name: design.name } },
    title: "Add more evidence for 1 condition",
  };
  open({ waiting: [owed], designs: [design] });
  const link = await screen.findByRole("link", {
    name: /Condition of approval.*Lending policy search: add more evidence for 1 condition/,
  });
  expect(link).toHaveAttribute("href", "#/requests/D-0001");
});
