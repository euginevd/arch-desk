import { type Play, playing } from "@arch-desk/architecture/testing";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import { desk, DESK_QUESTION } from "../../../apps/api/src/desk.ts";
import { deskAnswerer } from "../../../apps/api/src/desk-runner.ts";
import { createLoop } from "../../../apps/api/src/loop.ts";
import type { DeskQuestion } from "./questions.ts";
import type { Asked } from "./score.ts";
import { assistantWorld, ORG, type World } from "./world.ts";

// Asks the questions the way the app does: each one is saved, queued and answered by the same job
// handler, as the person asking.

export interface DeskRunOptions {
  questions: readonly DeskQuestion[];
  /** `ids` is what each @name stands for in this run. Only a stand-in needs it. */
  modelFor: (agent: Agent, ids: World["ids"]) => LanguageModel;
  onDone?: (id: string, problem: string | null) => void;
}

const LOOK_MS = 50;

const placed = (text: string, ids: World["ids"], as: "design" | "decision" = "design") =>
  text.replace(/@([a-z-]+)/g, (name, slug: string) => ids[slug]?.[as] ?? name);

export async function askAll({ questions, modelFor, onDone }: DeskRunOptions): Promise<Asked[]> {
  const world = await assistantWorld();
  const { db, ids } = world;
  const loop = createLoop({
    db,
    handlers: { [DESK_QUESTION]: deskAnswerer({ modelFor: (agent) => modelFor(agent, ids) }) },
    hasModel: true,
    pollMs: LOOK_MS,
    log: () => undefined,
  });
  loop.start();
  const store = desk(db);
  const asked: Asked[] = [];
  /** One person's questions, one after another: a new one would stop the one before. */
  const askFor = async (personId: string) => {
    const who = { orgId: ORG, personId };
    for (const question of questions.filter((each) => each.who === personId)) {
      const { id } = await store.ask(who, {
        question: question.question,
        page: placed(question.page, ids),
      });
      let turn;
      do {
        await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
        turn = (await store.conversation(who, id))?.turns[0];
      } while (turn?.status === "waiting");
      asked.push({ question, answer: turn?.answer ?? null, ids });
      onDone?.(question.id, turn?.answer ? null : (turn?.problem ?? "It was stopped."));
    }
  };
  try {
    await Promise.all([...new Set(questions.map((each) => each.who))].map(askFor));
  } finally {
    await loop.close();
    await world.close();
  }
  const order = (each: Asked) => questions.indexOf(each.question);
  return asked.sort((a, b) => order(a) - order(b));
}

interface Section {
  id: string;
  heading: string;
}

/** Every string under `key`, anywhere in what a tool handed back. */
const under = (value: unknown, key: string): string[] =>
  typeof value !== "object" || value === null
    ? []
    : Object.entries(value).flatMap(([name, each]) =>
        name === key && typeof each === "string" ? [each] : under(each, key),
      );

/**
 * A stand-in that answers every question right, from what the tools hand it. It proves the tools
 * reach each answer and that the scoring takes a right one, and it costs nothing. A look-up that
 * comes back without the words makes it say it doesn't know. `change` spoils an answer, for tests.
 */
export function standInAssistant(
  questions: readonly DeskQuestion[],
  ids: World["ids"],
  change: (question: DeskQuestion, answer: Record<string, unknown>) => object = (_, answer) =>
    answer,
): LanguageModel {
  const play: Play = (given, results) => {
    const question = questions.find((each) => given.part("question").includes(each.question));
    if (!question) throw new Error("Nobody wrote this question.");
    for (const { tool, output } of results) {
      const [error] = under(output, "error");
      if (error) throw new Error(`${question.id}, ${tool}: ${error}`);
    }
    const next = question.looks[results.length];
    if (next) {
      const entries = Object.entries(next.input).map(([name, value]) => {
        if (typeof value !== "string") return [name, value];
        if (!value.startsWith("#")) {
          return [name, placed(value, ids, name === "decision" ? "decision" : "design")];
        }
        const { data } = results.at(-1)?.output as { data: { sections: Section[] } };
        return [name, data.sections.find((each) => each.heading.endsWith(value.slice(1)))?.id];
      });
      return [{ tool: next.tool, input: Object.fromEntries(entries) as object }];
    }
    const found = results.map(({ output }) => JSON.stringify(output)).join("\n");
    const facts = question.says.map((group) =>
      group.find((each) => found.toLowerCase().includes(each.toLowerCase())),
    );
    const source = under(results.at(-1)?.output, "source")[0];
    const wanted = question.action;
    // The first id in a list or a record is its own.
    const target = wanted && under(results.at(-1)?.output, "id")[0];
    const answer = {
      found: true,
      headline: "Here is what I found.",
      points:
        facts.length && source && facts.every((each) => each !== undefined)
          ? facts.map((each) => ({ text: `It says **${each}**.`, source }))
          : [],
      next: "",
      action: wanted && target ? { kind: wanted.kind, id: target, words: "As you asked." } : null,
    };
    return [{ tool: "submit", input: { answer: change(question, answer) } }];
  };
  return playing(play);
}
