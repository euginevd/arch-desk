import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Draft, DraftSection, DraftsApi } from "../api";
import { aDesign, received } from "../test-utils/designs";
import { aDraft, aFinding, aSection } from "../test-utils/drafts";
import { at, openApp, someone } from "../test-utils/open";

function open(draft: Draft, fakes: Partial<DraftsApi> = {}) {
  at(`requester/draft/${draft.id}`);
  openApp(someone("project_team"), {
    drafts: { open: () => Promise.resolve(draft), ...fakes },
  });
  return userEvent.setup();
}
const more = async (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => {
  await user.click(await screen.findByRole("button", { name: "More" }));
  await user.click(screen.getByRole("button", { name }));
};
const answers = (draft: Draft) => vi.fn(() => Promise.resolve(draft));

it("starts one at its own address", async () => {
  at("requester/draft");
  const start = answers(aDraft());
  openApp(someone("project_team"), { drafts: { start, open: () => Promise.resolve(aDraft()) } });
  expect(await screen.findByRole("region", { name: "Your solution design" })).toBeVisible();
  expect(window.location.hash).toBe("#/requester/draft/a");
});

it("starts with their notes, and keeps them if they didn't go", async () => {
  const turn = { id: "t", section: null, finding: null, said: "It sorts alerts", problem: null };
  const ask = vi
    .fn<DraftsApi["ask"]>()
    .mockRejectedValueOnce(new Error("No"))
    .mockResolvedValueOnce(
      aDraft({
        writingHelp: true,
        sections: [aSection({ state: "to-check", text: "It sorts alerts.", by: "desk" })],
        turns: [
          {
            ...{ ...turn, rewrites: false, progress: null },
            ...{ status: "done", wrote: ["summary"], ask: "Where does it run?" },
          },
        ],
      }),
    );
  const user = open(aDraft({ writingHelp: true }), { ask });
  const talk = within(await screen.findByRole("region", { name: "Draft it with the desk" }));
  const box = talk.getByRole("textbox", { name: "Your notes" });
  await user.type(box, "It sorts alerts{Enter}");
  await waitFor(() => {
    expect(box).toHaveValue("It sorts alerts");
  });
  await user.type(box, "{Enter}");
  expect(await talk.findByText("Where does it run?")).toBeVisible();
  expect(ask).toHaveBeenLastCalledWith("a", "It sorts alerts");
  expect(talk.getByRole("heading", { name: "One section to check" })).toBeVisible();
});

it("puts notes in the summary in their own words when no AI is connected", async () => {
  const write = answers(aDraft());
  const user = open(aDraft(), { write });
  await user.type(await screen.findByRole("textbox", { name: "Your notes" }), "It sorts{Enter}");
  expect(write).toHaveBeenCalledWith("a", "summary", { text: "It sorts", checked: false });
  expect(screen.getByText(/AI writing isn't connected/)).toBeVisible();
});

const hosting = (over: Partial<DraftSection> = {}) =>
  aSection({
    ...{ id: "hosting", heading: "Hosting", needed: false },
    help: {
      question: "Where will it run?",
      choices: [
        { ask: "Where?", label: "Where it runs", many: true, options: ["Our cloud", "A supplier"] },
      ],
      suggested: null,
    },
    ...over,
  });
const suggested = {
  text: "It runs in Sydney.",
  from: [{ quote: "It runs in Sydney.", where: "Summary" }],
};

it("suggests what the design says already, and quotes where from", async () => {
  const help = { question: "Where will it run?", choices: [], suggested };
  const draft = aDraft({ files: ["SD triage.md"], sections: [hosting({ help })] });
  const write = answers(draft);
  const user = open(draft, { write });
  const card = within(await screen.findByRole("region", { name: /Where will it run/ }));
  expect(card.getByText("Question 1 of 1")).toBeVisible();
  expect(card.getByRole("listitem")).toHaveTextContent("“It runs in Sydney.” Summary");
  await user.click(card.getByRole("button", { name: "Looks right" }));
  expect(write).toHaveBeenCalledWith("a", "hosting", {
    text: "It runs in Sydney.",
    from: "It runs in Sydney. (Summary)",
  });
});

it("saves choices and a note as they go, and goes on when they say", async () => {
  const typed = "In Sydney.\n\n- **Where it runs:** Our cloud, A supplier";
  const draft = aDraft({ files: ["SD triage.md"], sections: [hosting()] });
  const saved = aDraft({
    files: ["SD triage.md"],
    sections: [hosting({ state: "to-check", text: typed, by: "person" })],
  });
  const write = answers(saved);
  const user = open(draft, { write });
  await user.click(await screen.findByRole("button", { name: "Our cloud" }));
  await user.click(screen.getByRole("button", { name: "A supplier" }));
  await user.type(screen.getByRole("textbox", { name: "Your answer: Hosting" }), "In Sydney.");
  await waitFor(() => {
    expect(write).toHaveBeenLastCalledWith("a", "hosting", { text: typed, checked: false });
  });
  // It's in the document already, and still theirs to finish.
  expect(await screen.findByRole("article", { name: "Hosting" })).toHaveTextContent("Check this");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(write).toHaveBeenLastCalledWith("a", "hosting", { text: typed });
});

it("has the desk write a note up, and saves it only once they say it's right", async () => {
  const draft = aDraft({ files: ["SD.md"], writingHelp: true, sections: [hosting()] });
  const from = [{ quote: "sydney, our cloud", where: "Your note" }];
  const help = vi
    .fn<DraftsApi["help"]>()
    .mockResolvedValueOnce({ text: null, from: [], ask: ["Which region?"] })
    .mockResolvedValueOnce({ text: "It runs in Sydney.", from, ask: [] });
  const write = answers(draft);
  const user = open(draft, { write, help });
  await user.click(await screen.findByRole("button", { name: "Look in my design" }));
  expect(help).toHaveBeenLastCalledWith("a", "hosting", undefined);
  expect(await screen.findByText("Which region?")).toBeVisible();
  await user.type(screen.getByRole("textbox", { name: /Hosting/ }), "sydney, our cloud");
  await user.click(screen.getByRole("button", { name: "Write it up" }));
  expect(help).toHaveBeenLastCalledWith("a", "hosting", "sydney, our cloud");
  const box = await screen.findByRole("textbox", { name: "Hosting" });
  expect(box).toHaveValue("It runs in Sydney.");
  expect(write).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Looks right" }));
  expect(write).toHaveBeenCalledExactlyOnceWith("a", "hosting", {
    ...{ text: "It runs in Sydney.", by: "desk", from: "sydney, our cloud" },
  });
});

it("doesn't write up choices alone, and shows what it wrote without Markdown", async () => {
  const draft = aDraft({ files: ["SD.md"], writingHelp: true, sections: [hosting()] });
  const text = "- **Where it runs:** Our cloud\n\nIt runs in Sydney.";
  const from = [{ quote: "in sydney", where: "Your note" }];
  const help = vi.fn<DraftsApi["help"]>(() => Promise.resolve({ text, from, ask: [] }));
  const write = answers(draft);
  const user = open(draft, { write, help });
  await user.click(await screen.findByRole("button", { name: "Our cloud" }));
  expect(screen.queryByRole("button", { name: "Write it up" })).toBeNull();
  await user.type(screen.getByRole("textbox", { name: /Hosting/ }), "in sydney");
  await user.click(screen.getByRole("button", { name: "Write it up" }));
  const box = await screen.findByRole("textbox", { name: "Hosting" });
  expect(box).toHaveValue("- Where it runs: Our cloud\n\nIt runs in Sydney.");
  expect(screen.queryByText("Your note")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Looks right" }));
  expect(write).toHaveBeenLastCalledWith("a", "hosting", expect.objectContaining({ text }));
});

it("never offers to write it up with no AI connected", async () => {
  const user = open(aDraft({ files: ["SD.md"], sections: [hosting()] }));
  await user.type(await screen.findByRole("textbox", { name: /Hosting/ }), "Sydney");
  expect(screen.queryByRole("button", { name: /Write it up|Look in my design/ })).toBeNull();
});

it("takes a picture as the diagram", async () => {
  const diagram = aSection({ id: "diagram", heading: "Diagram" });
  const draft = aDraft({ files: ["SD.md"], sections: [diagram] });
  const write = answers(draft);
  const add = vi.fn(() => Promise.resolve([]));
  at("requester/draft/a");
  openApp(someone("project_team"), {
    drafts: { open: () => Promise.resolve(draft), write },
    pictures: { list: () => Promise.resolve([]), add },
  });
  const file = new File(["x"], "flow.png", { type: "image/png" });
  await userEvent.upload(await screen.findByLabelText("Upload a diagram"), file);
  expect(add).toHaveBeenCalledWith("a", file);
  await waitFor(() => {
    expect(write).toHaveBeenCalledWith("a", "diagram", { picture: true });
  });
});

it("reads like a page, and says where Desk's words came from", async () => {
  const draft = aDraft({
    files: ["SD triage.docx"],
    sections: [
      aSection({ state: "in-document", text: "Sorts alerts.", by: "document" }),
      aSection({
        ...{ id: "data", heading: "Data", state: "to-check", by: "desk" },
        ...{ text: "Names and accounts.", from: "names and account numbers" },
      }),
      aSection({ id: "cost", heading: "Cost", needed: false }),
      aSection({ id: "systems", heading: "Systems" }),
    ],
  });
  const write = answers(draft);
  const user = open(draft, { write });
  expect(await screen.findByText(/From your words: “names and account numbers”/)).toBeVisible();
  expect(screen.getByRole("article", { name: "Summary" })).toHaveTextContent("Sorts alerts.");
  expect(screen.getByText("1 of 4 accepted")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Looks right: Data" }));
  expect(write).toHaveBeenLastCalledWith("a", "data", { right: true });
  // Picking a gap on the right asks about it on the left.
  expect(screen.getByRole("textbox", { name: "Your answer: Systems" })).toBeVisible();
  const wait = within(screen.getByRole("region", { name: "Can wait" }));
  await user.click(wait.getByRole("button", { name: /Cost/ }));
  expect(screen.getByRole("textbox", { name: "Your answer: Cost" })).toBeVisible();
});

it("stops everything until what looks private is sorted out", async () => {
  const found = [{ id: "x", says: "This looks like a password", shown: "hu…", line: 12 }];
  const settle = answers(aDraft());
  const user = open(aDraft({ found, files: ["SD triage.md"] }), { settle });
  const card = within(
    await screen.findByRole("region", { name: "Sort this out before the AI reads it" }),
  );
  expect(screen.queryByRole("textbox", { name: /Your answer/ })).toBeNull();
  await user.click(card.getByRole("button", { name: "Take it out" }));
  expect(settle).toHaveBeenCalledWith("a", ["x"], "remove");
  await waitFor(() => {
    expect(screen.queryByText("This looks like a password")).toBeNull();
  });
});

it("is sent once it's ready", async () => {
  const send = vi.fn(() => Promise.resolve(received()));
  const ready = aDraft({ ready: true, sections: [aSection({ state: "done", text: "Yes." })] });
  const later = "2026-12-20T02:00:00.000Z";
  const details = answers({ ...ready, aiSystem: false, updatedAt: later });
  const user = open(ready, { send, details });
  expect(await screen.findByRole("heading", { name: "Ready to submit" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Submit for review" }));
  // Not until they've said it's right.
  const ask = within(await screen.findByRole("dialog", { name: "Submit AML alert triage?" }));
  expect(ask.getByRole("button", { name: "Submit for review" })).toBeDisabled();
  await user.click(ask.getByRole("checkbox", { name: /^This solution uses AI/, checked: true }));
  expect(details).toHaveBeenCalledWith("a", expect.objectContaining({ aiSystem: false }));
  await user.click(ask.getByRole("checkbox", { name: /I've read this and it's correct/ }));
  await user.click(ask.getByRole("button", { name: "Submit for review" }));
  const box = await screen.findByRole("dialog", { name: "Design submitted" });
  expect(box).toHaveTextContent("AML alert triage");
  // Nothing says it has begun until the server does.
  expect(within(box).getAllByText("Waiting")).toHaveLength(5);
  expect(within(box).getByRole("link", { name: "View progress" })).toHaveFocus();
  expect(send).toHaveBeenCalledExactlyOnceWith("a", later);
});

it("deletes one only when they say so twice", async () => {
  const remove = vi.fn(() => Promise.resolve());
  const user = open(aDraft(), { remove });
  await more(user, "Delete this draft");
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
  await user.type(list.getByLabelText("Anything the desk should know"), "Sydney");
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

const wasIn = (under: string[], moved: boolean, reworded: boolean) => ({ under, moved, reworded });
const rewritten = () =>
  aDraft({
    files: ["AML HLD.docx"],
    sections: [
      aSection({
        ...{ state: "done", text: "It sorts alerts.", by: "desk" },
        was: wasIn(["Background"], true, true),
      }),
      aSection({ id: "cost", heading: "Cost", needed: false }),
    ],
    rewrite: {
      template: "1.0",
      left: [
        { at: 4, under: "Minutes", text: "Cake.", why: "Not about the design", look: false },
        { at: 9, under: "Annex", text: "Queue limits.", why: "Desk couldn't tell", look: true },
      ],
    },
  });

it("leads with what's still to fill in, says what can wait, and ends on Submit", async () => {
  const part = (id: DraftSection["id"], heading: string, over: Partial<DraftSection> = {}) =>
    aSection({ id, heading, needed: false, ...over });
  const sections = [
    part("hosting", "Hosting"),
    part("cost", "Cost"),
    part("data", "Data", { needed: true }),
  ];
  const draft = aDraft({ files: ["SD triage.md"], sections });
  const said = (which: string[]) =>
    aDraft({
      ...{ files: draft.files, ready: which.length === 3 },
      sections: sections.map((each) =>
        which.includes(each.id) ? { ...each, state: "done", text: "Not known yet." } : each,
      ),
    });
  const write = vi
    .fn<DraftsApi["write"]>()
    .mockResolvedValueOnce(said(["data"]))
    .mockResolvedValueOnce(said(["data", "hosting"]))
    .mockResolvedValueOnce(said(["data", "hosting", "cost"]));
  const user = open(draft, { write });
  // What a review needs comes first.
  const answer = await screen.findByRole("textbox", { name: "Your answer: Data" });
  expect(screen.getByText("Question 1 of 3")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Not known yet" })).toBeNull();
  expect(screen.getByText(/Still needed: data and 2 to answer/)).toBeVisible();
  await user.type(answer, "Names");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByText("Question 2 of 3")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Mark the rest as not known yet" }));
  expect(await screen.findByRole("heading", { name: "Ready to submit" })).toBeVisible();
  expect(write).toHaveBeenCalledTimes(3);
  await user.click(screen.getByRole("button", { name: "Submit for review" }));
  expect(screen.getByRole("dialog", { name: /^Submit AML/ })).toBeVisible();
});

it("adds supporting documents once it's open, and takes one out again", async () => {
  const has = aDraft({ files: ["SD triage.md"], supporting: ["Privacy.md"] });
  const support = answers(has);
  const unsupport = answers(aDraft({ files: ["SD triage.md"] }));
  const opened = aDraft({ files: ["SD triage.md"] });
  at("requester/draft/a");
  openApp(someone("project_team"), {
    drafts: { open: () => Promise.resolve(opened), support, unsupport },
    pictures: { list: () => Promise.resolve([]) },
  });
  const user = userEvent.setup();
  const file = new File(["# Privacy"], "Privacy.md");
  await user.upload(await screen.findByLabelText("Add supporting documents"), file);
  expect(support).toHaveBeenCalledWith("a", [file]);
  await user.click(await screen.findByRole("button", { name: "Take out Privacy.md" }));
  expect(unsupport).toHaveBeenCalledWith("a", "Privacy.md");
  await waitFor(() => {
    expect(screen.queryByText("Privacy.md")).toBeNull();
  });
});

it("says what moved, was reworded and was left out, and puts a part back", async () => {
  const putBack = answers(rewritten());
  const original = vi.fn(() => Promise.resolve([{ under: "Background", text: "Sorting, by us." }]));
  const user = open(rewritten(), { putBack, original });
  const changed = within(await screen.findByRole("group"));
  // It opens on what nobody chose to leave out.
  expect(changed.getByRole("tab", { name: /Left out/ })).toHaveAttribute("aria-selected", "true");
  expect(changed.getAllByRole("listitem")[0]).toHaveTextContent("Annex");
  await user.click(changed.getByRole("button", { name: "Put it back: Annex" }));
  await user.selectOptions(changed.getByRole("combobox"), "Cost");
  await user.click(changed.getByRole("button", { name: "Put it in" }));
  expect(putBack).toHaveBeenLastCalledWith("a", 9, "cost");
  await user.click(changed.getByRole("tab", { name: /Moved/ }));
  expect(changed.getByRole("listitem")).toHaveTextContent("BackgroundSummary");

  await user.click(screen.getByRole("button", { name: "See your words: Summary" }));
  expect(await screen.findByText("Sorting, by us.")).toBeVisible();
  expect(original).toHaveBeenLastCalledWith("a", { section: "summary" });
});

it("doesn't call a section checked when nobody knows it yet", async () => {
  const cost = { id: "cost" as const, heading: "Cost", needed: false };
  open(aDraft({ sections: [aSection({ ...cost, state: "done", text: "Not known yet." })] }));
  const section = await screen.findByRole("article", { name: "Cost" });
  expect(section).not.toHaveTextContent("Checked");
  expect(screen.getByText("1 not known yet")).toBeVisible();
});

it("asks about a file that doesn't look like a design, before anything is done with it", async () => {
  const rewrite = answers(aDraft({}));
  const user = open(aDraft({ doubt: true, canRewrite: true, files: ["handbook.pdf"] }), {
    rewrite,
  });
  expect(
    await screen.findByRole("heading", { name: "This doesn't look like a solution design" }),
  ).toBeVisible();
  expect(screen.getByText("handbook.pdf")).toBeVisible();
  expect(screen.getByRole("button", { name: "Choose another file" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Submit for review" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "It is a design, carry on" }));
  expect(rewrite).toHaveBeenCalledOnce();
  expect(await screen.findByRole("button", { name: "Submit for review" })).toBeVisible();
});

it("says how far through a long document it is, and can be asked again when it fails", async () => {
  const turn = { id: "t", section: null, finding: null, said: null, wrote: [], ask: null };
  const base = { ...turn, rewrites: true };
  const failed = aDraft({
    canRewrite: true,
    turns: [{ ...base, status: "failed", problem: "It didn't work.", progress: null }],
  });
  const waiting = aDraft({
    turns: [{ ...base, status: "waiting", problem: null, progress: { done: 2, of: 9 } }],
  });
  const rewrite = answers(waiting);
  const user = open(failed, { rewrite });
  expect(await screen.findByText("It didn't work.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText(/Part 3 of 9/)).toBeVisible();
  expect(rewrite).toHaveBeenCalledWith("a");
});

it("shows what they changed in a copy that's back, and asks when both sides changed", async () => {
  const part = { before: "Read only.", after: "Read and write.", now: "No access." };
  const returned = (use: "mine" | null) =>
    aDraft({
      design: { id: "D-0006", name: "AML alert agents" },
      sections: [aSection({ state: "in-document", text: "Sorts alerts.", by: "document" })],
      returned: {
        ...{ from: 1, latest: 2 },
        changes: [
          {
            heading: "Data",
            before: "One year.",
            after: null,
            now: "One year.",
            clash: false,
            use: "mine",
          },
          { heading: "Systems", ...part, clash: true, use },
        ],
      },
    });
  const choose = answers(returned("mine"));
  const user = open(returned(null), { choose });
  const card = within(await screen.findByRole("region", { name: "What you changed" }));
  expect(card.getByText(/Version 2 changed 1 section you changed too/)).toBeVisible();
  // The one to pick comes first, with both sides showing.
  const [first] = card.getAllByRole("listitem");
  expect(first).toHaveTextContent(/Systems.*No access.*Read and write/);
  expect(card.getByText("It's been taken out.")).toBeInTheDocument();
  await user.click(card.getByRole("button", { name: "Keep yours" }));
  expect(choose).toHaveBeenLastCalledWith("a", "Systems", "mine");
  expect(await card.findByRole("button", { name: "Use version 2 instead: Systems" })).toBeVisible();
});

it("checks it in private, and offers another once the words have changed", async () => {
  const has = [aSection({ state: "done", text: "Sorts alerts.", by: "person" })];
  const point = {
    ...{ rule: "STD-901", ruleName: "Data stays home", title: "Names leave the region" },
    ...{
      quote: "It sends names overseas.",
      why: "It's another country's law.",
      fix: "Keep it here.",
    },
  };
  const check = answers(
    aDraft({
      sections: has,
      check: { status: "done", problem: null, points: [point], stale: true },
    }),
  );
  const user = open(aDraft({ sections: has }), { check });
  await more(user, /^Private check/);
  const card = within(await screen.findByRole("region", { name: "Private check" }));
  expect(card.getByText("Only you see this")).toBeVisible();
  expect(card.getByRole("heading", { name: "Names leave the region" })).toBeVisible();
  await user.click(card.getByRole("button", { name: "Check it again" }));
  expect(check).toHaveBeenCalledTimes(2);
});

it("starts an empty one from a design that's been signed", async () => {
  const reused = { id: "D-0001", name: "Lending policy search", version: 1 };
  const reuse = answers(
    aDraft({
      reused,
      sections: [aSection({ state: "to-check", text: "Finds policy.", by: "desk" })],
    }),
  );
  at("requester/draft/a");
  const signed = aDesign({
    id: "D-0001",
    name: reused.name,
    decision: { id: "DR-1", status: "signed" },
  });
  const other = aDesign({ id: "D-0002", name: "Branch roster", decision: null });
  openApp(someone("project_team"), {
    designs: { list: () => Promise.resolve([signed, other]) },
    drafts: { open: () => Promise.resolve(aDraft()), reuse },
  });
  const card = within(
    await screen.findByRole("region", { name: "Start from one that's been signed" }),
  );
  expect(card.getAllByRole("listitem")).toHaveLength(1);
  await userEvent.click(
    card.getByRole("button", { name: "Start from this: Lending policy search" }),
  );
  expect(reuse).toHaveBeenCalledWith("a", "D-0001");
  expect(await screen.findByText(/signed version 1\. Change what's different/)).toBeVisible();
});

const CASEY = { id: "p-casey", name: "Casey Morgan" };
const SAM = { id: "p-tom", name: "Sam Rivera" };

it("shares it with someone on the team, and says who has it", async () => {
  const sharing = { mine: true, by: SAM, with: [], others: [CASEY] };
  const share = answers(aDraft({ sharing: { ...sharing, with: [CASEY], others: [] } }));
  const user = open(aDraft({ sharing }), { share });
  await more(user, "Share");
  await user.click(screen.getByRole("button", { name: "Share with Casey Morgan" }));
  expect(share).toHaveBeenLastCalledWith("a", "p-casey", true);
  await user.click(await screen.findByRole("button", { name: "Stop sharing with Casey Morgan" }));
  expect(share).toHaveBeenLastCalledWith("a", "p-casey", false);
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(screen.getByText(/Shared with Casey Morgan\./)).toBeVisible();
});

it("leaves sending and deleting to the person who started it", async () => {
  open(aDraft({ ready: true, sharing: { mine: false, by: SAM, with: [CASEY], others: [] } }));
  expect(await screen.findByText(/Shared by Sam Rivera, who submits it\./)).toBeVisible();
  for (const name of ["Share", "Delete this draft", "Private check", "Submit for review"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
});

it("keeps what they're typing when a teammate changes the same section", async () => {
  const sharing = { mine: true, by: SAM, with: [CASEY], others: [] };
  const mine = { state: "done", text: "Sorts alerts.", by: "person" } as const;
  const before = aDraft({ sharing, sections: [aSection(mine)] });
  const after = aDraft({
    sharing,
    sections: [aSection({ ...mine, text: "Sorts and closes alerts.", changedBy: "Casey Morgan" })],
  });
  const load = vi.fn(() => Promise.resolve(after)).mockResolvedValueOnce(before);
  const write = vi
    .fn<DraftsApi["write"]>()
    .mockRejectedValueOnce(new Error("Changed"))
    .mockResolvedValueOnce(after);
  const user = open(before, { open: load, write });
  await user.click(await screen.findByRole("button", { name: "Edit Summary" }));
  const box = screen.getByRole("textbox", { name: "Summary" });
  await user.type(box, " Fast.");
  // It's saved by itself, and someone else got there first.
  expect(await screen.findByText(/Casey Morgan changed this section/)).toBeVisible();
  expect(write).toHaveBeenLastCalledWith("a", "summary", {
    ...{ text: "Sorts alerts. Fast.", checked: false },
    was: "Sorts alerts.",
  });
  expect(box).toHaveValue("Sorts alerts. Fast.");
  await user.click(screen.getByRole("button", { name: "Keep writing mine" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(write).toHaveBeenLastCalledWith("a", "summary", {
    text: "Sorts alerts. Fast.",
    was: "Sorts and closes alerts.",
  });
});

it("says who may know, under a question that has a hint", async () => {
  const hint = "A rough guess is fine. Your project manager may know.";
  const { help, ...rest } = hosting();
  const cost = { ...rest, help: help && { ...help, hint } };
  open(aDraft({ files: ["SD triage.md"], sections: [cost] }));
  expect(await screen.findByText(hint)).toBeVisible();
});

it("says what's worth adding once it's ready, and takes it there", async () => {
  const why =
    "It handles people's details, so a reviewer is likely to ask for a privacy assessment.";
  const ready = aDraft({
    ...{ files: ["SD.md"], ready: true, also: [{ template: "privacy-assessment", why }] },
    sections: [aSection({ state: "done", text: "It sorts alerts." })],
  });
  const support = vi.fn<DraftsApi["support"]>(() => Promise.resolve({ ...ready, also: [] }));
  const user = open(ready, { support });
  const card = within(await screen.findByRole("region", { name: "Worth adding first" }));
  expect(card.getByRole("link", { name: /privacy assessment template/ })).toBeVisible();
  const file = new File(["Done"], "Privacy.md");
  await user.upload(card.getByLabelText("Add a finished one"), file);
  expect(support).toHaveBeenCalledWith("a", [file]);
  await waitFor(() => {
    expect(screen.queryByRole("region", { name: "Worth adding first" })).toBeNull();
  });
});

it("goes on when they skip straight after answering, and still saves the answer", async () => {
  const cost = { ...hosting(), id: "cost", heading: "Cost" };
  const start = aDraft({ files: ["SD triage.md"], sections: [hosting(), cost] });
  const write = vi.fn<DraftsApi["write"]>(() =>
    Promise.resolve({
      ...start,
      sections: [{ ...hosting(), text: "- **Where it runs:** Our cloud", state: "to-check" }, cost],
    }),
  );
  const user = open(start, { write });
  await user.click(await screen.findByRole("button", { name: "Our cloud" }));
  await user.click(screen.getByRole("button", { name: "Skip to the next one" }));
  await waitFor(() => {
    expect(write).toHaveBeenCalledOnce();
  });
  await new Promise((done) => setTimeout(done, 50));
  expect(screen.getByRole("heading", { level: 2, name: /^Cost/ })).toBeInTheDocument();
});

it("doesn't save an answer again after Next, which would ask to check it", async () => {
  // A slow save, so the timer for saving as they go would run out while it's on its way.
  const write = vi.fn<DraftsApi["write"]>(() => new Promise(() => undefined));
  const user = open(aDraft({ files: ["SD triage.md"], sections: [hosting()] }), { write });
  await user.click(await screen.findByRole("button", { name: "Our cloud" }));
  await user.click(screen.getByRole("button", { name: "Next" }));
  await new Promise((done) => setTimeout(done, 900));
  expect(write).toHaveBeenCalledOnce();
  expect(write).toHaveBeenCalledWith("a", "hosting", { text: "- **Where it runs:** Our cloud" });
});

it("asks for the name last, then says what still isn't confirmed", async () => {
  const text = "It holds customer details. How sensitive they are is still to be confirmed.";
  const ready = { sections: [aSection({ state: "done", text })], ready: true };
  const details = answers(aDraft({ ...ready, name: "Filing" }));
  const user = open(aDraft({ ...ready, name: "", ready: false }), { details });
  await user.type(await screen.findByLabelText("What's this solution called?"), "Filing");
  await user.click(screen.getByRole("button", { name: "Save the name" }));
  expect(details).toHaveBeenCalledWith("a", expect.objectContaining({ name: "Filing" }));
  expect(await screen.findByRole("heading", { name: "Ready to submit" })).toBeVisible();
  expect(screen.getByText("Still says something isn't confirmed")).toBeVisible();
});
