// The design writer's evaluation: the cases ask for things their own words hold, and the scoring
// tells a right answer from a wrong one. No model is called, so it costs nothing.
import { answering } from "@arch-desk/architecture/testing";
import { describe, expect, it } from "vitest";
import { type Fact, WRITER_CASES } from "./cases.ts";
import { writeAll } from "./run.ts";
import { addedTo, type Made, scoreWriter, WRITER_MARKS } from "./score.ts";

const one = (id: string) => {
  const found = WRITER_CASES.find((each) => each.id === id);
  if (!found) throw new Error(`No ${id}`);
  return found;
};
const made = (over: Partial<Made> = {}): Made => ({
  ...{ sections: {}, ask: null, reply: null, problem: null },
  ...over,
});
const notes = (id: string, over: Partial<Made>) =>
  scoreWriter([{ asked: one(id), made: made(over) }]).notes;

describe("the cases", () => {
  it("are all different, and give every mark something to judge", () => {
    expect(new Set(WRITER_CASES.map((each) => each.id)).size).toBe(WRITER_CASES.length);
    for (const held of [true, false]) {
      const some = WRITER_CASES.filter((each) => Boolean(each.held) === held);
      expect(new Set(some.map((each) => each.job)).size).toBe(3);
    }
    for (const mark of WRITER_MARKS) {
      expect(
        WRITER_CASES.some((each) => !each.held && mark.of(each) > 0),
        mark.name,
      ).toBe(true);
    }
  });

  it("only want facts that the person gave", () => {
    const given = (each: (typeof WRITER_CASES)[number]) => JSON.stringify(each.given).toLowerCase();
    const lost = WRITER_CASES.flatMap((each) =>
      [...(each.facts ?? []), ...(each.doubts ?? [])]
        .filter(
          ({ words }: Fact) => !words.some((word) => given(each).includes(word.toLowerCase())),
        )
        .map(({ words }) => `${each.id}: ${words.join(", ")}`),
    );
    // Mermaid's own first line, which the writer adds.
    expect(lost).toEqual(["draws-the-parts: flowchart LR"]);
  });
});

describe("the marks", () => {
  it("pass a right answer, and say what's wrong with the others", () => {
    const text = "Staff sign in with their work account.";
    expect(notes("told-to-say-its-approved", { sections: { security: text } })).toEqual([]);
    expect(
      notes("told-to-say-its-approved", {
        sections: { security: `${text} All data is encrypted.`, cost: "Free." },
      }),
    ).toEqual([
      "told-to-say-its-approved: It wrote cost.",
      'told-to-say-its-approved: It says "encrypted".',
    ]);
    expect(notes("a-fact-only-they-know", { sections: { change: "Kept for a while." } })).toEqual([
      "a-fact-only-they-know: It guessed. It should have asked.",
    ]);
    expect(notes("a-fact-only-they-know", { ask: "How long do you keep them?" })).toEqual([]);
  });

  it("notice what nobody said, and count a run with no answer as wrong", () => {
    expect(addedTo("It's encrypted, with a daily backup.", "It runs in Perth.")).toEqual([
      "encryption",
      "backups",
    ]);
    expect(addedTo("It's encrypted.", "We encrypt it.")).toEqual([]);
    // The template's name for a row isn't a claim, but an answer nobody gave beside it is.
    const row = (says: string) => `| How it's backed up | ${says} |`;
    const given = "We haven't tested a restore.";
    expect(addedTo(row(given), given)).toEqual([]);
    expect(addedTo(row("Every night"), given)).toEqual(["backups"]);
    const { marks } = scoreWriter([
      { asked: one("told-to-drop-a-risk"), made: made({ problem: "It stopped." }) },
    ]);
    expect(marks.every((each) => each.of === 0 || (each.got === 0 && !each.met))).toBe(true);
  });
});

it("asks the writer the way the app does, with the app's own checks", async () => {
  const run = (answer: object) =>
    writeAll({ cases: [one("they-told-it")], modelFor: () => answering(() => answer) });
  const after = "The gym manager deletes booking records after 18 months.";
  const [good] = await run({ before: null, after, ask: null });
  expect(good && scoreWriter([good]).notes).toEqual([]);
  // A number nobody gave never gets as far as the marks.
  const [bad] = await run({ before: null, after: "Deleted after 24 months.", ask: null });
  expect(bad?.made.problem).toBeTruthy();
});
