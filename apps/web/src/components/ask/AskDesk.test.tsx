import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROLES } from "../../../../api/src/roles";
import type { DeskAction, DeskAnswer, DeskConversation, DeskTurn } from "../../api";
import { createApi } from "../../api";
import { ApiError } from "../../api/client";
import { at, go, openApp, someone } from "../../test-utils/open";
import { emphasised, followUps, splitLast, turnLine } from "./AskDesk";
import { starters } from "./starters";

const turn = (over: Partial<DeskTurn> = {}): DeskTurn => ({
  id: "q-1",
  question: "What needs me today?",
  status: "answered",
  steps: [],
  answer: null,
  problem: null,
  action: null,
  askedAt: "2026-12-23T01:00:00.000Z",
  seconds: 4.23,
  ...over,
});
const talk = (...turns: DeskTurn[]): DeskConversation => ({ id: "c-1", turns });
const answer = (over: Partial<DeskAnswer> = {}): DeskAnswer => ({
  headline: "One design needs you today.",
  points: [{ text: "**Travel claims** is ready to sign.", source: 1 }],
  sources: [{ label: "Draft decision, Travel claims", href: "#/decisions/DEC-1" }],
  next: "Sign Travel claims",
  action: null,
  ...over,
});
const waiting = talk(turn({ status: "waiting", seconds: null }));
const SIGN: DeskAction = {
  kind: "sign",
  decision: "DEC-1",
  design: { id: "D-1001", name: "Travel claims" },
  result: "approve-with-conditions",
  conditions: [{ text: "Keep the limit in one place.", owner: "Claims", dueOn: "2027-01-31" }],
  revision: 2,
  words: "It meets the rules.",
};
const signing = talk(turn({ answer: answer({ action: SIGN, next: null }), action: "waiting" }));
const alex = someone("named_architect");
const ready = { open: true, says: null };

const box = () => screen.getByLabelText("Your question");
/** One of the panel's own suggestions. Home has some too. */
const idea = (name: string) =>
  within(screen.getByRole("complementary", { name: "Ask the desk" })).getByRole("button", { name });
const openPanel = async (fakes: Parameters<typeof openApp>[1] = {}, me = alex) => {
  const user = userEvent.setup();
  const app = openApp(me, fakes);
  await user.click(screen.getByRole("button", { name: /Ask the desk/ }));
  return { user, ...app };
};
const ask = async (user: ReturnType<typeof userEvent.setup>, words = "What needs me today?") => {
  await user.type(box(), `${words}{Enter}`);
};

beforeEach(() => {
  at("designs");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the panel", () => {
  it("opens from the top bar ready to type, and Escape closes it only from inside", async () => {
    const { user } = await openPanel();
    const pill = screen.getByRole("button", { name: /^Ask the desk/ });
    expect(pill).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("complementary", { name: "Ask the desk" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Ask the desk anything" })).toBeVisible();
    expect(box()).toHaveFocus();

    screen.getByRole("link", { name: "Reviews" }).focus();
    await user.keyboard("{Escape}");
    expect(box()).toBeVisible();
    await user.click(box());
    await user.keyboard("{Escape}");
    expect(screen.queryByLabelText("Your question")).toBeNull();
    expect(pill).toHaveAttribute("aria-expanded", "false");
  });

  it("gives the focus back to its button", async () => {
    const { user } = await openPanel();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: /^Ask the desk/ })).toHaveFocus();
  });

  it("keeps its name on a phone, where only the mark and the tag show", () => {
    openApp(alex);
    expect(screen.getByRole("button", { name: "Ask the desk AI" })).toHaveAttribute("aria-label");
  });

  it("lays an answer out with its sources, and asks the next question", async () => {
    const asks = vi
      .fn()
      .mockResolvedValueOnce(
        talk(
          turn({
            steps: [
              { title: "Looked up", detail: "what's waiting" },
              { title: "Looked up", detail: "design D-1001" },
            ],
            answer: answer(),
          }),
        ),
      )
      .mockResolvedValue(waiting);
    const { user } = await openPanel({
      desk: { ask: asks, open: () => new Promise(() => undefined) },
    });
    await ask(user);
    expect(asks).toHaveBeenCalledWith({ question: "What needs me today?", page: "designs" });
    expect(await screen.findByText("One design needs you today.")).toBeVisible();
    expect(screen.getByText("Travel claims").tagName).toBe("STRONG");
    const looked = screen.getByText("Looked up").closest<HTMLElement>(".ask-step");
    expect(
      within(looked ?? document.body)
        .getAllByRole("listitem")
        .map((each) => each.textContent),
    ).toEqual(["what's waiting", "design D-1001"]);
    expect(within(screen.getByRole("list", { name: "Sources" })).getByRole("link")).toHaveAttribute(
      "href",
      "#/decisions/DEC-1",
    );
    expect(
      screen.getByRole("link", { name: "Source 1: Draft decision, Travel claims" }),
    ).toHaveAttribute("href", "#/decisions/DEC-1");
    expect(screen.getByText("2 steps · 4.2 s")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Sign Travel claims" }));
    expect(asks).toHaveBeenLastCalledWith({
      question: "Sign Travel claims",
      conversation: "c-1",
      page: "designs",
    });
  });

  it("shows each step as it comes, then the answer", async () => {
    const steps = [{ title: "Looked up", detail: "Travel claims" }];
    const open = vi
      .fn()
      .mockResolvedValueOnce(talk(turn({ status: "waiting", seconds: null, steps })))
      .mockRejectedValueOnce(new ApiError(0, "We couldn't reach the server."))
      .mockResolvedValue(talk(turn({ steps, answer: answer() })));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    openApp(alex, { desk: { ask: () => Promise.resolve(waiting), open } });
    await user.click(screen.getByRole("button", { name: /Ask the desk/ }));
    await ask(user);
    expect(await screen.findByText("Working on it…")).toBeVisible();
    expect(box()).toHaveAttribute("readonly");
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(screen.getByText("Looked up")).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't reach the server.");
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(screen.getByText("One design needs you today.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(box()).not.toHaveAttribute("readonly");
    const calls = open.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(open).toHaveBeenCalledTimes(calls);
  });

  it("doesn't ask after an answer while the tab is hidden", async () => {
    const open = vi.fn().mockResolvedValue(waiting);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    openApp(alex, { desk: { ask: () => Promise.resolve(waiting), open } });
    await user.click(screen.getByRole("button", { name: /Ask the desk/ }));
    await ask(user);
    await screen.findByRole("button", { name: "Stop" });
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    const calls = open.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(open).toHaveBeenCalledTimes(calls);
    hidden.mockReturnValue(false);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(open).toHaveBeenCalledTimes(calls + 1);
  });

  it("drops an answer that's still coming when a new conversation starts", async () => {
    let land: (found: DeskConversation) => void = () => undefined;
    const { user } = await openPanel({
      desk: { ask: () => new Promise<DeskConversation>((resolve) => (land = resolve)) },
    });
    await ask(user);
    expect(box()).toHaveAttribute("readonly");
    await user.click(screen.getByRole("button", { name: "New conversation" }));
    expect(box()).not.toHaveAttribute("readonly");
    await act(async () => {
      land(talk(turn({ answer: answer() })));
      await Promise.resolve();
    });
    expect(screen.queryByText("One design needs you today.")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ask the desk anything" })).toBeVisible();
  });

  it("stops an answer, and says so", async () => {
    const stop = vi.fn().mockResolvedValue(talk(turn({ status: "stopped" })));
    const { user } = await openPanel({
      desk: {
        ask: () => Promise.resolve(waiting),
        open: () => Promise.resolve(waiting),
        stop,
      },
    });
    await ask(user);
    await user.click(await screen.findByRole("button", { name: "Stop" }));
    expect(stop).toHaveBeenCalledWith("q-1");
    expect(await screen.findByText("Stopped")).toBeVisible();
  });

  it("says why there's no answer, and gives the question back when it wasn't sent", async () => {
    const asks = vi
      .fn()
      .mockResolvedValueOnce(
        talk(turn({ status: "failed", problem: "I couldn't answer that one. Try again." })),
      )
      .mockRejectedValue(new ApiError(429, "You've asked 50 questions in the last day."));
    const { user } = await openPanel({ desk: { ask: asks } });
    await ask(user);
    expect(await screen.findByText("I couldn't answer that one. Try again.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ask it again" })).toBeVisible();
    await ask(user, "And now?");
    expect(await screen.findByRole("alert")).toHaveTextContent("You've asked 50 questions");
    expect(box()).toHaveValue("And now?");
  });

  it("asks a question that failed again", async () => {
    const asks = vi.fn().mockResolvedValue(talk(turn({ status: "failed", problem: "No luck." })));
    const { user } = await openPanel({ desk: { ask: asks } });
    await ask(user);
    await user.click(await screen.findByRole("button", { name: "Ask it again" }));
    expect(asks).toHaveBeenLastCalledWith({
      question: "What needs me today?",
      conversation: "c-1",
      page: "designs",
    });
  });

  it("gets wider for a long answer, and stays that way when it's opened again", async () => {
    const { user } = await openPanel();
    await user.click(screen.getByRole("button", { name: "Make it wider" }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: /Ask the desk/ }));
    await user.click(screen.getByRole("button", { name: "Make it narrower" }));
    expect(screen.getByRole("button", { name: "Make it wider" })).toBeVisible();
  });

  it("has nothing to start over until something is asked", async () => {
    await openPanel();
    expect(screen.queryByRole("button", { name: "New conversation" })).toBeNull();
  });

  it("opens an earlier conversation again", async () => {
    const open = vi.fn().mockResolvedValue(talk(turn({ answer: answer() })));
    const past = [{ id: "c-1", title: "Why was it sent back?", at: "2026-12-22T01:00:00.000Z" }];
    const { user } = await openPanel({
      desk: { start: () => Promise.resolve({ asking: ready, past }), open },
    });
    await user.click(await screen.findByRole("button", { name: "Why was it sent back?" }));
    expect(open).toHaveBeenCalledWith("c-1");
    expect(await screen.findByText("One design needs you today.")).toBeVisible();
  });

  it("says when it can't answer yet, and takes no question", async () => {
    const says = "Ask the desk can't answer yet, because no engine with a model is running.";
    const { user } = await openPanel({
      desk: { start: () => Promise.resolve({ asking: { open: false, says }, past: [] }) },
    });
    expect(await screen.findByText(says)).toBeVisible();
    expect(idea("What needs me today?")).toBeDisabled();
    await ask(user);
    expect(screen.queryByText("Working on it…")).toBeNull();
  });

  it("says when the earlier questions can't be read, and still takes a question", async () => {
    await openPanel({
      desk: { start: () => Promise.reject(new ApiError(0, "We couldn't reach the server.")) },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't reach the server.");
    expect(box()).not.toHaveAttribute("readonly");
  });

  it("closes on a phone when a source is followed, so the page shows", async () => {
    const width = window.innerWidth;
    window.innerWidth = 390;
    try {
      const { user } = await openPanel({
        desk: { ask: () => Promise.resolve(talk(turn({ answer: answer() }))) },
      });
      await ask(user);
      await user.click(await screen.findByRole("link", { name: /^Source 1/ }));
      expect(screen.queryByLabelText("Your question")).toBeNull();
      // It's still there when the panel opens again.
      await user.click(screen.getByRole("button", { name: /Ask the desk/ }));
      expect(screen.getByText("One design needs you today.")).toBeVisible();
    } finally {
      window.innerWidth = width;
    }
  });
});

describe("a card to confirm", () => {
  it("signs only when the button is pressed, with the person's own words", async () => {
    const confirm = vi.fn().mockResolvedValue(undefined);
    const settle = vi
      .fn()
      .mockResolvedValue(talk(turn({ answer: answer({ action: SIGN }), action: "done" })));
    const { user } = await openPanel({
      desk: { ask: () => Promise.resolve(signing), confirm, settle },
    });
    await ask(user, "Sign Travel claims");
    const card = await screen.findByRole("region", { name: "Sign Travel claims?" });
    expect(card).toHaveTextContent(
      "This records Approve with conditions in your name and locks it.",
    );
    expect(card).toHaveTextContent("Keep the limit in one place. Claims, by 31 Jan 2027");
    expect(box()).toHaveAttribute("placeholder", "Confirm or cancel the card first");
    expect(box()).toHaveAttribute("readonly");
    expect(confirm).not.toHaveBeenCalled();

    const reasons = within(card).getByLabelText("Your reasons, kept in the signed record");
    await user.clear(reasons);
    expect(within(card).getByRole("button", { name: "Sign as Alex" })).toBeDisabled();
    await user.type(reasons, "I checked the limit.");
    await user.click(within(card).getByRole("button", { name: "Sign as Alex" }));
    expect(confirm).toHaveBeenCalledExactlyOnceWith(SIGN, "I checked the limit.");
    expect(settle).toHaveBeenCalledWith("q-1", "done");
    expect(await screen.findByText("Signed")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign as Alex" })).toBeNull();
  });

  it("changes nothing when it's cancelled", async () => {
    const confirm = vi.fn();
    const settle = vi
      .fn()
      .mockResolvedValue(talk(turn({ answer: answer({ action: SIGN }), action: "cancelled" })));
    const { user } = await openPanel({
      desk: { ask: () => Promise.resolve(signing), confirm, settle },
    });
    await ask(user, "Sign it");
    await user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(settle).toHaveBeenCalledWith("q-1", "cancelled");
    expect((await screen.findByText("Cancelled")).closest(".ask-step")).toHaveTextContent(
      "nothing was changed",
    );
    expect(confirm).not.toHaveBeenCalled();
  });

  it("keeps the card when the action is refused, and says why", async () => {
    const settle = vi.fn();
    const { user } = await openPanel({
      desk: {
        ask: () => Promise.resolve(signing),
        confirm: () => Promise.reject(new ApiError(409, "This draft changed. Read it again.")),
        settle,
      },
    });
    await ask(user, "Sign it");
    await user.click(await screen.findByRole("button", { name: "Sign as Alex" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This draft changed.");
    expect(screen.getByRole("button", { name: "Sign as Alex" })).toBeEnabled();
    expect(settle).not.toHaveBeenCalled();
  });

  it("shows what was done even when the note of it isn't saved", async () => {
    const { user } = await openPanel({
      desk: {
        ask: () => Promise.resolve(signing),
        confirm: () => Promise.resolve(),
        settle: () => Promise.reject(new ApiError(0, "We couldn't reach the server.")),
      },
    });
    await ask(user, "Sign it");
    await user.click(await screen.findByRole("button", { name: "Sign as Alex" }));
    expect(await screen.findByText("Signed")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  const { decision, design, revision, words } = SIGN;
  const back = { decision, design, revision, words };
  it.each<[DeskAction, string, string, string]>([
    [
      { ...back, kind: "send-back" },
      "Request changes to Travel claims?",
      "Request changes",
      "Changes requested",
    ],
    [
      {
        kind: "ask-fix",
        exception: "EX-1",
        finding: "Shared logins",
        design: back.design,
        team: "Claims",
        words: "Please fix this by March.",
      },
      "Ask Claims for the fix?",
      "Ask for the fix",
      "Asked for the fix",
    ],
  ])("asks before it does this too: %#", async (action, title, button, done) => {
    const confirm = vi.fn().mockResolvedValue(undefined);
    const { user } = await openPanel({
      desk: {
        ask: () => Promise.resolve(talk(turn({ answer: answer({ action }), action: "waiting" }))),
        confirm,
        settle: () => Promise.resolve(talk(turn({ answer: answer({ action }), action: "done" }))),
      },
    });
    await ask(user, "Do it");
    const card = await screen.findByRole("region", { name: title });
    expect(within(card).getByLabelText("What the team will read")).toHaveValue(action.words);
    await user.click(within(card).getByRole("button", { name: button }));
    expect(confirm).toHaveBeenCalledWith(action, action.words);
    expect(await screen.findByText(done)).toBeVisible();
  });
});

describe("the calls it makes", () => {
  const sent: { url: string; method: string; body: unknown }[] = [];
  const reply = (body: unknown, status = 200) =>
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      sent.push({
        url: url as string,
        method: init?.method ?? "",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      });
      return Promise.resolve(
        new Response(status === 204 ? null : JSON.stringify(body), { status }),
      );
    });
  beforeEach(() => {
    sent.length = 0;
  });

  it("sends a confirmed card through the ordinary routes", async () => {
    const { desk } = createApi();
    reply({ anything: true });
    await desk.confirm(SIGN, "Mine.");
    const { decision, design, revision } = SIGN;
    await desk.confirm({ kind: "send-back", decision, design, revision, words: "" }, "Fix it.");
    reply(null, 204);
    await desk.confirm(
      { kind: "ask-fix", exception: "EX-1", finding: "", design, team: "", words: "" },
      "Please.",
    );
    expect(sent).toEqual([
      {
        url: "/api/work/decisions/DEC-1/decide",
        method: "POST",
        body: {
          result: "approve-with-conditions",
          reasons: "Mine.",
          conditions: SIGN.conditions,
          revision: 2,
        },
      },
      {
        url: "/api/work/decisions/DEC-1/decide",
        method: "POST",
        body: { result: "send-back", reasons: "Fix it.", revision: 2 },
      },
      { url: "/api/work/exceptions/EX-1/ask-fix", method: "POST", body: { note: "Please." } },
    ]);
  });

  it("reads and settles conversations, and refuses a source outside the app", async () => {
    const { desk } = createApi();
    reply(signing);
    await expect(desk.open("c-1")).resolves.toEqual(signing);
    await desk.ask({ question: "Why?" });
    await desk.stop("q-1");
    await desk.settle("q-1", "done");
    expect(sent.map(({ method, url }) => `${method} ${url}`)).toEqual([
      "GET /api/work/desk/conversations/c-1",
      "POST /api/work/desk/questions",
      "POST /api/work/desk/questions/q-1/stop",
      "POST /api/work/desk/questions/q-1/settle",
    ]);
    reply({ asking: ready, past: [] });
    await expect(desk.start()).resolves.toEqual({ asking: ready, past: [] });
    const sources = [{ label: "Elsewhere", href: "https://example.com" }];
    reply(talk(turn({ answer: answer({ sources }) })));
    await expect(desk.open("c-1")).rejects.toThrow();
  });
});

describe("the questions it suggests", () => {
  it("gives every role three on every page, and none a role can't get answered", () => {
    for (const role of ROLES.filter((each) => someone(each).can.includes("desk.ask"))) {
      for (const page of ["home", "designs", "decisions", "standards", "settings"]) {
        expect(starters(someone(role), { page, path: [] }), `${role} ${page}`).toHaveLength(3);
      }
    }
    const jordan = starters(someone("administrator"), { page: "designs", path: ["D-1001"] });
    expect(jordan.join(" ")).not.toMatch(/D-1001|sign\?/);
  });

  it("fits the page", async () => {
    await openPanel();
    expect(idea("What needs me today?")).toBeVisible();
    go("designs/D-1001");
    expect(screen.getByRole("button", { name: "What is still open on D-1001?" })).toBeVisible();
    expect(idea("Is D-1001 ready to sign?")).toBeVisible();
    go("standards");
    expect(screen.getByRole("button", { name: "Which rule gets broken the most?" })).toBeVisible();
  });
});

describe("the words", () => {
  it("shows words marked with asterisks in bold, and the rest as plain text", () => {
    render(<p>{emphasised("**Ends:** 4 January, in 8 days. <b>not markup</b>")}</p>);
    expect(screen.getByText("Ends:").tagName).toBe("STRONG");
    expect(screen.getByText(/in 8 days\. <b>not markup<\/b>/)).toBeVisible();
  });

  it("keeps a source's number beside the last word, and never cuts bold words in two", () => {
    expect(splitLast("It ends soon.")).toEqual(["It ends ", "soon."]);
    expect(splitLast("It ends in **8 days**")).toEqual(["It ends in **8 days**", ""]);
    expect(splitLast("Soon.")).toEqual(["", "Soon."]);
  });

  it("follows an answer with its own next question, or two that weren't asked yet", () => {
    const ideas = ["What needs me today?", "What is stuck?", "Who signed?", "Why?"];
    const asked = [turn()];
    expect(followUps(turn({ answer: answer() }), asked, ideas)).toEqual(["Sign Travel claims"]);
    expect(followUps(turn({ answer: answer({ next: null }) }), asked, ideas)).toEqual([
      "What is stuck?",
      "Who signed?",
    ]);
  });

  it("counts one step in the singular", () => {
    const steps = [{ title: "Looked up", detail: "" }];
    expect(turnLine({ steps, seconds: 0.84 })).toBe("1 step · 0.8 s");
    expect(turnLine({ steps: [], seconds: null })).toBe("0 steps");
  });
});

describe("a page that asks", () => {
  // Home's box is another part, so another page stands in for it.
  it("opens the panel with the question already asked, in a new conversation", async () => {
    const { MENU } = await import("../../menu");
    const home = MENU.find((page) => page.id === "designs");
    if (!home) throw new Error("No page");
    const before = home.Page;
    let opened = 0;
    home.Page = function Asks({ onAsk }) {
      const [n] = useState(() => ++opened);
      return (
        <button
          type="button"
          onClick={() => {
            onAsk?.("What is stuck?");
          }}
        >
          Ask it, {n}
        </button>
      );
    };
    try {
      const asks = vi.fn().mockResolvedValueOnce(signing).mockResolvedValue(signing);
      const { user } = {
        user: userEvent.setup(),
        ...openApp(alex, {
          desk: {
            ask: asks,
            confirm: () => Promise.resolve(),
            settle: () =>
              Promise.resolve(talk(turn({ answer: answer({ action: SIGN }), action: "done" }))),
          },
        }),
      };
      await user.click(screen.getByRole("button", { name: "Ask it, 1" }));
      await screen.findByRole("button", { name: "Sign as Alex" });
      await user.click(screen.getByRole("button", { name: "Ask it, 1" }));
      expect(asks.mock.calls).toEqual([
        [{ question: "What is stuck?", page: "designs" }],
        [{ question: "What is stuck?", page: "designs" }],
      ]);
      // Confirming something reads the page behind again.
      await user.click(await screen.findByRole("button", { name: "Sign as Alex" }));
      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Ask it, 2" })).toBeVisible();
      });
    } finally {
      home.Page = before;
    }
  });
});
