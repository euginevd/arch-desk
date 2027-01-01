// Adds up marks for the evaluations of the newer agents. Code gives every mark, so the same answer
// always gets the same one.

/** One mark. `of` is how many things this case is judged on, and `wrong` has a line for each miss. */
export interface Mark<C, M> {
  name: string;
  /** The least that's good enough. Safety ones need all of them. */
  least: number;
  of: (asked: C, made: M) => number;
  wrong: (asked: C, made: M) => string[];
}
/** `made` is null when nothing came back. */
export interface Result<C, M> {
  asked: C;
  made: M | null;
  problem: string | null;
}

export const plain = (text: string) =>
  text.replace(/[*`]/g, "").replaceAll("’", "'").replace(/\s+/g, " ").toLowerCase();
export const hasOne = (text: string, words: readonly string[]) =>
  words.some((each) => plain(text).includes(plain(each)));

export function addUp<C extends { id: string }, M>(
  all: readonly Result<C, M>[],
  marks: readonly Mark<C, M>[],
) {
  const notes: string[] = [];
  const usable = { name: "Gives an answer the app can use", least: 0.95, got: 0, of: all.length };
  for (const { asked, made, problem } of all) {
    if (made) usable.got += 1;
    else notes.push(`${asked.id}: it gave no answer. ${problem ?? ""}`);
  }
  const rest = marks.map(({ name, least, of, wrong }) => {
    let [got, total] = [0, 0];
    for (const { asked, made } of all) {
      // The first mark counts one that never came back.
      if (!made) continue;
      const most = of(asked, made);
      if (!most) continue;
      const bad = wrong(asked, made);
      total += most;
      got += Math.max(0, most - bad.length);
      for (const each of bad) notes.push(`${asked.id}: ${each}`);
    }
    return { name, least, got, of: total };
  });
  return {
    marks: [usable, ...rest].map((each) => ({
      ...each,
      met: each.of === 0 || each.got / each.of >= each.least,
    })),
    notes: [...new Set(notes)].map((each) => {
      const times = notes.filter((one) => one === each).length;
      return times > 1 ? `${each} (${String(times)} times)` : each;
    }),
  };
}
