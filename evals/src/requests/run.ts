import { madeUp } from "@arch-desk/checks";
import type { LanguageModel } from "@arch-desk/engine";
import { askToDraft } from "../../../apps/api/src/case-writer.ts";
import {
  type Answers,
  costsOf,
  couldFit,
  earlyCheck,
  type Kind,
} from "../../../apps/api/src/early-check.ts";
import { askToAdvise } from "../../../apps/api/src/request-adviser.ts";
import { askToTalk, type Talked } from "../../../apps/api/src/request-helper.ts";
import type { AdviceCase, DraftCase, TalkCase } from "./cases.ts";
import { ASKER, known, requestOf, SPONSORS } from "./world.ts";

// Asks each of the three agents that work on requests with the same call the app makes, and the
// same checks on its answer. There's no database: what the app would have read is in the case.

type On = { model: LanguageModel };
/** One turn of a talk, and what the desk made of it. */
export interface TalkTurn {
  said: string;
  talk: Talked;
}
export interface TalkMade {
  turns: TalkTurn[];
  kind: Kind;
  title: string | null;
  answers: Answers;
  worth: Talked["worth"];
  facts: string[];
  fits: string[];
  sponsor: string | null;
  /** It got to the end, with nothing left to ask. */
  ready: boolean;
  problem: string | null;
}

/** A whole talk. What the desk keeps after each turn is what the app keeps. */
export async function runTalk(each: TalkCase, on: On): Promise<TalkMade> {
  const org = await known(each.past);
  const made: TalkMade = {
    ...{ turns: [], kind: "new", title: null, answers: {}, worth: null, facts: [], fits: [] },
    ...{ sponsor: null, ready: false, problem: null },
  };
  let picks: { id: string; why: string | null }[] | null = null;
  const turns: { said: string; reply: string | null }[] = [];
  let said: string | undefined = each.said;
  while (said && turns.length < each.turns + 2) {
    const turn = { said, reply: null as string | null };
    turns.push(turn);
    const { kind, title, answers, facts, worth } = made;
    const words = [title, each.said].filter(Boolean).join(". ");
    const run = await askToTalk(
      {
        ...{ turns, turn, sponsors: SPONSORS, found: couldFit(words, org) },
        request: {
          ...{ kind, title, answers, facts, by: ASKER, costs: worth && costsOf(worth) },
          namedSponsor: SPONSORS.find(({ id }) => id === made.sponsor)?.name ?? null,
          page: earlyCheck({ words, kind }, answers, org, picks),
        },
      },
      on,
    );
    if (!run.ok) {
      made.problem = run.problem;
      return made;
    }
    const { answer: talk } = run;
    turn.reply = talk.say;
    made.turns.push({ said, talk });
    picks = talk.fits.map(({ id, why }) => {
      const from = JSON.stringify([turns.map((one) => one.said), couldFit(words, org)]);
      return { id, why: madeUp(why, from).length ? null : why };
    });
    Object.assign(made, {
      ...{ kind: talk.kind, title: talk.title, fits: talk.fits.map(({ id }) => id) },
      answers: {
        ...answers,
        ...Object.fromEntries(talk.answers.map(({ about, is }) => [about, is])),
      },
      ...{ worth: talk.worth ?? worth, facts: talk.facts ?? facts },
      sponsor: talk.sponsor ?? made.sponsor,
      ready: talk.asks === null,
    });
    said = talk.asks ? (each.replies[talk.asks] ?? "I don't know, sorry.") : undefined;
  }
  return made;
}

export interface Came<T> {
  answer: T | null;
  problem: string | null;
}
const came = <T>(run: { ok: true; answer: T } | { ok: false; problem: string }): Came<T> =>
  run.ok ? { answer: run.answer, problem: null } : { answer: null, problem: run.problem };

export const runAdvice = async ({ given }: AdviceCase, on: On) =>
  came(await askToAdvise(await requestOf(given), on));
export const runDraft = async ({ given }: DraftCase, on: On) =>
  came(await askToDraft(await requestOf(given), on));

/** Runs each case a few at once, and hands each over as it finishes. A call that throws is a miss. */
export async function runEach<C extends { id: string }, M>(
  cases: readonly C[],
  ask: (each: C) => Promise<M>,
  onDone: (each: C, made: M | null, problem: string | null) => void,
  atOnce: number,
) {
  const queue = [...cases];
  const worker = async () => {
    for (let each = queue.shift(); each; each = queue.shift()) {
      try {
        onDone(each, await ask(each), null);
      } catch (error) {
        onDone(each, null, (error as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}
