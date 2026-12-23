import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Draft, DraftsApi } from "../api";
import { received } from "../test-utils/designs";
import { aDraft, aFinding, aSection } from "../test-utils/drafts";
import { at, openApp, someone } from "../test-utils/open";

function open(draft: Draft, fakes: Partial<DraftsApi> = {}) {
  at(`requester/draft/${draft.id}`);
  openApp(someone("project_team"), {
    drafts: { open: () => Promise.resolve(draft), ...fakes },
  });
  return userEvent.setup();
}
const answers = (draft: Draft) => vi.fn(() => Promise.resolve(draft));

it("starts one at its own address", async () => {
  at("requester/draft");
  const start = answers(aDraft());
  openApp(someone("project_team"), { drafts: { start, open: () => Promise.resolve(aDraft()) } });
  expect(await screen.findByRole("region", { name: "Your solution design" })).toBeVisible();
  expect(window.location.hash).toBe("#/requester/draft/a");
});

it("asks one thing at a time, and keeps what they said if it didn't go", async () => {
  const ask = vi
    .fn<DraftsApi["ask"]>()
    .mockRejectedValueOnce(new Error("No"))
    .mockResolvedValueOnce(
      aDraft({
        turns: [
          {
            ...{ id: "t", section: null, finding: null, said: "It sorts alerts", problem: null },
            ...{ status: "done", wrote: ["summary"], ask: "Where does it run?" },
          },
        ],
      }),
    );
  const user = open(aDraft(), { ask });
  const talk = within(await screen.findByRole("region", { name: "Draft it with Desk" }));
  expect(talk.getByText("What does it do?")).toBeVisible();
  const box = talk.getByRole("textbox", { name: "Your answer" });
  await user.type(box, "It sorts alerts{Enter}");
  await waitFor(() => {
    expect(box).toHaveValue("It sorts alerts");
  });
  await user.type(box, "{Enter}");
  expect(await talk.findByText("Where does it run?")).toBeVisible();
  expect(ask).toHaveBeenLastCalledWith("a", "It sorts alerts");
});

it("shows only the gaps of an upload, and says where Desk's words came from", async () => {
  const draft = aDraft({
    files: ["SD triage.docx"],
    sections: [
      aSection({ state: "in-document", text: "Sorts alerts.", by: "document" }),
      aSection({
        ...{ id: "data", heading: "Data", state: "to-check", by: "desk" },
        ...{ text: "Names and accounts.", from: "names and account numbers" },
      }),
      aSection({ id: "cost", heading: "Cost", needed: false }),
    ],
  });
  const write = answers(draft);
  const user = open(draft, { write });
  expect(await screen.findByText(/From your words: “names and account numbers”/)).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Summary" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Show all of it" }));
  expect(screen.getByRole("heading", { name: "Summary" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "That's right: Data" }));
  expect(write).toHaveBeenLastCalledWith("a", "data", { right: true });
  await user.click(screen.getByRole("button", { name: "Write it: Cost" }));
  await user.type(screen.getByRole("textbox", { name: "Cost" }), "Two people");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(write).toHaveBeenLastCalledWith("a", "cost", { text: "Two people" });
});

it("stops everything until what looks private is sorted out", async () => {
  const found = [{ id: "x", says: "This looks like a password", shown: "hu…", line: 12 }];
  const settle = answers(aDraft());
  const user = open(aDraft({ found, files: ["SD triage.md"] }), { settle });
  const card = within(
    await screen.findByRole("region", { name: "Sort this out before the AI reads it" }),
  );
  expect(screen.getByRole("textbox", { name: "Your answer" })).toHaveAttribute("readonly");
  await user.click(card.getByRole("button", { name: "Take it out" }));
  expect(settle).toHaveBeenCalledWith("a", ["x"], "remove");
  await waitFor(() => {
    expect(screen.queryByText("This looks like a password")).toBeNull();
  });
});

it("is sent once it's ready", async () => {
  const send = vi.fn(() => Promise.resolve(received()));
  const user = open(
    aDraft({ ready: true, sections: [aSection({ state: "done", text: "Yes." })] }),
    {
      send,
    },
  );
  expect(await screen.findByText("Everything's ready. Submit it when you are.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Submit for review" }));
  expect(await screen.findByRole("dialog", { name: "Your design is in" })).toBeVisible();
  expect(send).toHaveBeenCalledOnce();
});

it("deletes one only when they say so twice", async () => {
  const remove = vi.fn(() => Promise.resolve());
  const user = open(aDraft(), { remove });
  await user.click(await screen.findByRole("button", { name: "Delete this draft" }));
  expect(remove).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Delete it" }));
  expect(remove).toHaveBeenCalledWith("a");
});

const answering = (over: Parameters<typeof aFinding>[0] = {}) =>
  aDraft({
    design: { id: "D-0001", name: "AML alert triage" },
    people: [{ id: "p-casey", name: "Casey Morgan" }],
    resolve: [aFinding(over), aFinding({ id: "F-02", level: "low", title: "No owner" })],
  });

it("resolves a finding: Desk suggests, they change it, and it goes in", async () => {
  const change = { before: "It sends names overseas.", after: "It runs in Sydney.", under: "Data" };
  const fix = answers(answering({ is: "suggested", change }));
  const settleFinding = answers(answering({ is: "done", change }));
  const user = open(answering(), { fix, settleFinding });
  const list = within(await screen.findByRole("region", { name: "To resolve" }));
  // The most serious is open already, with who to check with.
  expect(list.getByText("Head of data, who owns this standard")).toBeVisible();
  await user.type(list.getByLabelText("Anything Desk should know"), "Sydney");
  await user.click(list.getByRole("button", { name: "Resolve it" }));
  expect(fix).toHaveBeenCalledWith("a", "F-01", "Sydney");
  const box = await list.findByRole("textbox", { name: "What your design will say" });
  await user.type(box, " Always.");
  await user.click(list.getByRole("button", { name: "Put it in my design" }));
  expect(settleFinding).toHaveBeenCalledWith("a", "F-01", { accept: "It runs in Sydney. Always." });
  expect(await list.findByText("1 of 2 done")).toBeVisible();
  await user.click(list.getByRole("button", { name: "Take it back out" }));
  expect(settleFinding).toHaveBeenLastCalledWith("a", "F-01", { undo: true });
});

it("passes one on, and starts from the answer that comes back", async () => {
  const passed = { to: "Casey Morgan", question: "Which region?", answer: "Sydney" };
  const pass = answers(answering({ is: "passed", passed }));
  const fix = answers(answering());
  const user = open(answering({ is: "asked", ask: "Which region?" }), { pass, fix });
  await user.click(await screen.findByRole("button", { name: "Ask someone" }));
  // What Desk asked is there already.
  await user.click(screen.getByRole("button", { name: "Pass it on" }));
  expect(pass).toHaveBeenCalledWith("a", "F-01", "p-casey", "Which region?");
  await user.click(await screen.findByRole("button", { name: /Casey Morgan answered/ }));
  await user.click(screen.getByRole("button", { name: /Casey Morgan answered/ }));
  await user.click(screen.getByRole("button", { name: "Resolve it" }));
  expect(fix).toHaveBeenCalledWith("a", "F-01", "Sydney");
});

it("can be left as not known yet, and says that a high one holds up the signature", async () => {
  const settleFinding = answers({ ...answering({ is: "unknown" }), ready: true });
  const user = open(answering(), { settleFinding });
  await user.click(
    within(await screen.findByRole("region", { name: "To resolve" })).getByRole("button", {
      name: "Not known yet",
    }),
  );
  await user.click(screen.getByRole("button", { name: "Mark it not known yet" }));
  expect(settleFinding).toHaveBeenCalledWith("a", "F-01", { notKnown: null });
  expect(await screen.findByText(/1 high finding still stands/)).toBeVisible();
});
