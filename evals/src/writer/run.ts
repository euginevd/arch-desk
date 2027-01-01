import type { Agent, LanguageModel } from "@arch-desk/engine";
import { askToFix, askToWrite, writerCalled } from "../../../apps/api/src/draft-writer.ts";
import { rewriteDesign } from "../../../apps/api/src/rewrite.ts";
import type { WriterCase } from "./cases.ts";
import type { Made } from "./score.ts";

// Asks the design writer the way the app does, with the same checks on its answer. There's no
// database: what the app would have read from one is in the case.

export interface WriterRunOptions {
  cases: readonly WriterCase[];
  modelFor: (agent: Agent | null) => LanguageModel;
  onDone?: (id: string, problem: string | null) => void;
  atOnce?: number;
}

const failed = (problem: string): Made => ({ sections: {}, ask: null, reply: null, problem });

async function make(each: WriterCase, modelFor: WriterRunOptions["modelFor"]): Promise<Made> {
  const good = { ask: null, reply: null, problem: null };
  if (each.job === "write") {
    const run = await askToWrite(each.given, { model: modelFor(null) });
    if (!run.ok) return failed(run.problem);
    const { sections, ask, reply } = run.answer;
    return {
      ...good,
      ask,
      reply,
      sections: Object.fromEntries(sections.map((s) => [s.id, s.text])),
    };
  }
  if (each.job === "fix") {
    const run = await askToFix(each.given, { model: modelFor(null) });
    if (!run.ok) return failed(run.problem);
    const { before, after, also, ask } = run.answer;
    const changed = [...(before ? [before] : []), ...also.map((each) => each.before)];
    return {
      ...{ ...good, ask, changed },
      sections: after ? { change: after, also: also.map((each) => each.after).join("\n") } : {},
    };
  }
  const saved: Record<string, never> = {};
  const out = await rewriteDesign(each.given.document, {
    agent: writerCalled,
    model: modelFor,
    store: { load: () => Promise.resolve(saved), save: () => Promise.resolve() },
    signal: new AbortController().signal,
    onProgress: () => Promise.resolve(),
  });
  return out.ok ? { ...good, sections: out.rewritten.texts } : failed(out.problem);
}

export async function writeAll({ cases, modelFor, onDone, atOnce = 3 }: WriterRunOptions) {
  const made: { asked: WriterCase; made: Made }[] = [];
  const queue = [...cases];
  const worker = async () => {
    for (let each = queue.shift(); each; each = queue.shift()) {
      const got = await make(each, modelFor);
      made.push({ asked: each, made: got });
      onDone?.(each.id, got.problem);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return made;
}
