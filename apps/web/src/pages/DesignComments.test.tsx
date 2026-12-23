import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type DesignComment, type ReviewApi, type ReviewedDesign } from "../api";
import { design } from "../test-utils/design";
import { at, openApp, someone } from "../test-utils/open";

const alex = someone("named_architect");
const sam = someone("project_team");
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Range.prototype.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList;
});
afterEach(() => {
  document.getSelection()?.removeAllRanges();
});

const QUOTE = "sends the customer's name";
const comment = (over: Partial<DesignComment> = {}): DesignComment => ({
  id: "c-1",
  version: 1,
  heading: "Data",
  quote: QUOTE,
  place: { section: "s-2", nth: 0, changed: false },
  resolved: null,
  notes: [
    {
      ...{ id: "n-1", by: "Alex Reid", side: "architect", mine: false, unread: true },
      ...{ words: "Can we mask it?", at: "2026-12-20T01:00:00.000Z" },
    },
  ],
  ...over,
});
const ok = () => vi.fn(() => Promise.resolve());

async function openPage(
  me: typeof alex,
  list: DesignComment[],
  fakes: Partial<ReviewApi> = {},
  page: ReviewedDesign = design(),
  path = "designs/D-1",
) {
  const api = {
    open: () => Promise.resolve({ page, tag: '"t"' }),
    comments: vi.fn(() => Promise.resolve(list)),
    readComments: ok(),
    ...{ comment: ok(), replyTo: ok(), resolve: ok() },
    ...fakes,
  };
  at(path);
  openApp(me, { review: api });
  await screen.findByRole("heading", { name: page.name, level: 1 });
  return api;
}
const tab = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("tab", { name }));
};
const press = (name: string | RegExp, inside: HTMLElement = document.body) => {
  fireEvent.click(within(inside).getByRole("button", { name }));
};
const write = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label, { selector: "textarea" }), { target: { value } });
};
const data = () => screen.getByRole("region", { name: "Data" });
/** Selects these words in the section about data, as a mouse would. */
async function select(words: string) {
  const all = document.createTreeWalker(data(), NodeFilter.SHOW_TEXT);
  for (let node = all.nextNode() as Text | null; node; node = all.nextNode() as Text | null) {
    const from = node.data.indexOf(words);
    if (from < 0) continue;
    document.getSelection()?.setBaseAndExtent(node, from, node, from + words.length);
  }
  fireEvent(document, new Event("selectionchange"));
  return screen.findByRole("button", { name: "Comment" });
}

describe("comments on a design", () => {
  it("start on selected words, and keep what was typed when sending fails", async () => {
    const send = vi.fn<ReviewApi["comment"]>(() => Promise.resolve());
    send.mockRejectedValueOnce(new ApiError(409, "Version 2 has come in."));
    const api = await openPage(alex, [], { comment: send });
    tab(/^(Full design|Design)$/);
    fireEvent.click(await select(QUOTE));
    expect(within(data()).getByText(QUOTE)).toBeInTheDocument();
    write("Your comment", " Can we mask it? ");
    press("Comment", data());
    expect(await screen.findByText("Version 2 has come in.")).toBeInTheDocument();
    expect(screen.getByLabelText("Your comment")).toHaveValue(" Can we mask it? ");
    press("Comment", data());
    await waitFor(() => {
      expect(screen.queryByLabelText("Your comment")).not.toBeInTheDocument();
    });
    expect(send).toHaveBeenLastCalledWith("D-1", {
      ...{ version: 1, section: "s-2", quote: QUOTE, words: "Can we mask it?" },
      before: expect.stringMatching(/The summary step $/) as string,
      after: expect.stringMatching(/^ to a model/) as string,
    });
    expect(api.comments).toHaveBeenCalledTimes(2);
  });

  it("can be on a whole section, with only a keyboard, and be let go", async () => {
    const api = await openPage(sam, []);
    tab(/^(Full design|Design)$/);
    press("Comment on the whole of Data");
    expect(screen.getByLabelText("Your comment")).toHaveFocus();
    press("Cancel", data());
    expect(screen.queryByLabelText("Your comment")).not.toBeInTheDocument();
    press("Comment on the whole of Data");
    write("Your comment", "Add the region.");
    press("Comment", data());
    await waitFor(() => {
      expect(api.comment).toHaveBeenCalledWith("D-1", {
        ...{ version: 1, section: "s-2", quote: null, before: "", after: "" },
        words: "Add the region.",
      });
    });
  });

  it("show beside their section, are read by being seen, and take a reply", async () => {
    const api = await openPage(sam, [comment()]);
    tab(/^(Full design|Design)$/);
    const card = await within(data()).findByRole("article", { name: `Comment on: ${QUOTE}` });
    expect(card).toHaveTextContent("Alex Reid");
    await waitFor(() => {
      expect(api.readComments).toHaveBeenCalledWith("D-1", "n-1");
    });
    press("Reply", card);
    write("Your reply", "Yes.");
    press("Reply", card);
    await waitFor(() => {
      expect(api.replyTo).toHaveBeenCalledWith("D-1", "c-1", "Yes.");
    });
    press("Resolve", await within(data()).findByRole("article"));
    await waitFor(() => {
      expect(api.resolve).toHaveBeenCalledWith("D-1", "c-1", true);
    });
  });

  it("hide once resolved, until they're asked for", async () => {
    const resolved = { by: "Sam Rivera", at: "2026-12-20T02:00:00.000Z" };
    const api = await openPage(alex, [comment({ resolved })]);
    tab(/^(Full design|Design)$/);
    const show = await screen.findByRole("button", { name: "Show 1 resolved comment" });
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    fireEvent.click(show);
    const card = screen.getByRole("article");
    expect(card).toHaveTextContent("Resolved by Sam Rivera");
    expect(within(card).queryByRole("button", { name: "Reply" })).not.toBeInTheDocument();
    press("Open again", card);
    await waitFor(() => {
      expect(api.resolve).toHaveBeenCalledWith("D-1", "c-1", false);
    });
  });

  it("say so when their words have changed, or their section has gone", async () => {
    await openPage(
      alex,
      [
        comment({ place: { section: "s-2", nth: null, changed: true } }),
        comment({
          ...{ id: "c-2", quote: null, heading: "Costs" },
          place: { section: null, nth: null, changed: true },
        }),
      ],
      {},
      design({ version: 2, shown: 2 }),
    );
    tab(/^(Full design|Design)$/);
    expect(await within(data()).findByRole("article")).toHaveTextContent(
      "These words have changed since version 1.",
    );
    const lost = screen.getByRole("region", { name: "Comments on words that have gone" });
    expect(lost).toHaveTextContent("The whole of Costs");
    expect(lost).toHaveTextContent("This section has gone since version 1.");
  });

  it("are in the messages too, whole, with a way to the words", async () => {
    await openPage(sam, [comment()], {}, design({ comments: 1 }));
    tab(/Messages/);
    const card = await screen.findByRole("article", { name: `Comment on: ${QUOTE}` });
    expect(card).toHaveTextContent("Can we mask it?");
    expect(within(card).getByRole("button", { name: "Reply" })).toBeInTheDocument();
    const link = within(card).getByRole("link", { name: "See it in the design" });
    expect(link).toHaveAttribute("href", "#/requests/D-1/comments/c-1");
  });

  it("open at the one the address names, even when it's resolved", async () => {
    const resolved = { by: "Sam Rivera", at: "2026-12-20T02:00:00.000Z" };
    await openPage(alex, [comment({ resolved })], {}, design(), "designs/D-1/comments/c-1");
    const card = await screen.findByRole("article");
    await waitFor(() => {
      expect(card).toHaveFocus();
    });
    expect(screen.getByRole("tab", { name: "Full design", selected: true })).toBeInTheDocument();
  });

  it("are only for reading on an older version", async () => {
    await openPage(alex, [comment()], {}, design({ version: 2 }), "designs/D-1/1");
    tab(/^(Full design|Design)$/);
    await within(data()).findByRole("article");
    expect(screen.queryByRole("button", { name: /Comment on the whole/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reply|Resolve/ })).not.toBeInTheDocument();
  });
});
