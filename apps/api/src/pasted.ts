// Someone can paste part of a document into a question to the desk, and whoever wrote it could have
// put an instruction in it. The person's own words are the only ones the assistant answers to, so
// what's plainly copied in is taken out of them and handed over apart, as data.

/** A row of a table, in Markdown or as Word and Excel paste it, and a quoted line. */
const COPIED = /^\s*(?:\||>|[^|]*\S\s*\|\s*\S[^|]*\||[^\t]*\S\t+\S)/;
const FENCE = /^\s*(?:```|~~~)/;

export function splitPasted(question: string): { own: string; pasted: string } {
  const own: string[] = [];
  const pasted: string[] = [];
  let fenced = false;
  for (const line of question.split(/\r\n?|\n/)) {
    const fence = FENCE.test(line);
    (fenced || fence || COPIED.test(line) ? pasted : own).push(line);
    if (fence) fenced = !fenced;
  }
  return { own: own.join("\n").trim(), pasted: pasted.join("\n").trim() };
}
