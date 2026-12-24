import { useCallback, useEffect, useRef, useState } from "react";
import {
  type DeskAction,
  type DeskApi,
  type DeskConversation,
  type DeskStart,
  type DeskTurn,
  problem,
} from "../../api";

/** How often an answer is asked after while it's on its way. */
const POLL_MS = 800;
/** After a poll that failed. */
const SLOW_MS = 4000;
/** What the server takes as a page's address. */
const PAGE = /^[\w-]+(\/[\w.-]+)*$/;

/**
 * The one conversation the panel shows. It lives with the page frame, so closing the panel or
 * moving to another page keeps it. `page` is where the person is, which "this design" means.
 */
export function useDesk(api: DeskApi, page: string, onChanged: () => void) {
  const [open, setOpen] = useState(false);
  const [wide, setWide] = useState(false);
  const [start, setStart] = useState<DeskStart | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [current, setCurrent] = useState<DeskConversation | null>(null);
  /** A question on its way to the server, shown at once. */
  const [sending, setSending] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Goes up with each new conversation, so an answer still on its way lands nowhere.
  const generation = useRef(0);

  const last = current?.turns.at(-1);
  const waiting = last?.status === "waiting" ? last : null;
  const card = last?.action === "waiting" && last.answer?.action ? last : null;

  const load = useCallback(() => {
    api.start().then(
      (loaded) => {
        setStart(loaded);
        setStartError(null);
      },
      (caught: unknown) => {
        setStartError(problem(caught));
      },
    );
  }, [api]);

  // On a phone the panel covers the page, so going to another page shows that page.
  useEffect(() => {
    const moved = () => {
      if (window.innerWidth <= 560) setOpen(false);
    };
    window.addEventListener("hashchange", moved);
    return () => {
      window.removeEventListener("hashchange", moved);
    };
  }, []);

  // Ask after the answer while it's coming. Not while the panel is shut or the tab is hidden.
  const conversation = current?.id;
  const polling = open && waiting !== null && !busy;
  useEffect(() => {
    if (!polling || conversation === undefined) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = (ms: number) => {
      clearTimeout(timer);
      timer = document.hidden ? undefined : setTimeout(() => void look(), ms);
    };
    const look = async () => {
      let next = POLL_MS;
      try {
        const found = await api.open(conversation);
        if (!live) return;
        setCurrent(found);
        setError(null);
      } catch (caught) {
        if (!live) return;
        setError(problem(caught));
        next = SLOW_MS;
      }
      wait(next);
    };
    const onVisible = () => {
      wait(0);
    };
    wait(POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [api, conversation, polling]);

  /** One change to the conversation. Answers whether it worked and still matters. */
  async function run(work: () => Promise<DeskConversation>): Promise<boolean> {
    const asked = generation.current;
    setBusy(true);
    setError(null);
    try {
      const found = await work();
      if (asked !== generation.current) return false;
      setCurrent(found);
      return true;
    } catch (caught) {
      if (asked === generation.current) setError(problem(caught));
      return false;
    } finally {
      if (asked === generation.current) setBusy(false);
    }
  }

  function afresh() {
    generation.current += 1;
    setBusy(false);
    setSending(null);
    setError(null);
    setCurrent(null);
  }

  async function send(question: string, carryOn: string | undefined) {
    const trimmed = question.trim();
    if (!trimmed) return;
    const asked = generation.current;
    setSending(trimmed);
    setText("");
    const worked = await run(() =>
      api.ask({
        question: trimmed,
        ...(carryOn === undefined ? {} : { conversation: carryOn }),
        ...(PAGE.test(page) && page.length <= 200 ? { page } : {}),
      }),
    );
    if (asked !== generation.current) return;
    setSending(null);
    // Nobody should have to type it again.
    if (!worked) setText(trimmed);
  }

  return {
    open,
    /** Twice the width, for a long answer. */
    wide,
    toggleWide: () => {
      setWide(!wide);
    },
    start,
    startError,
    turns: current?.turns ?? [],
    sending,
    text,
    setText,
    busy,
    error,
    working: sending !== null || waiting !== null,
    waiting,
    card,
    show: () => {
      setOpen(true);
      load();
    },
    close: () => {
      setOpen(false);
    },
    /** From the panel: carries on the conversation. */
    ask: (question: string) => {
      if (busy || waiting || card) return;
      void send(question, current?.id);
    },
    /** From a page: a new conversation, with the question already asked. */
    onAsk: (question: string) => {
      afresh();
      setOpen(true);
      load();
      void send(question, undefined);
    },
    startOver: () => {
      afresh();
      load();
    },
    reopen: (id: string) => void run(() => api.open(id)),
    stop: () => {
      if (waiting) void run(() => api.stop(waiting.id));
    },
    cancel: (turn: DeskTurn) => void run(() => api.settle(turn.id, "cancelled")),
    /** Only ever called by the card's own button. */
    confirm: async (turn: DeskTurn, action: DeskAction, words: string) => {
      await run(async () => {
        await api.confirm(action, words);
        onChanged();
        // It's done, whether or not the note of it reaches the person's history.
        return api.settle(turn.id, "done").catch(() => ({
          id: current?.id ?? "",
          turns: (current?.turns ?? []).map((each) =>
            each.id === turn.id ? { ...each, action: "done" as const } : each,
          ),
        }));
      });
    },
  };
}
export type DeskState = ReturnType<typeof useDesk>;
