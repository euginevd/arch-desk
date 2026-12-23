// Finding tags and comments in text from outside. A pattern that looks for a far-off end goes back
// over the same text for every start, so a file of nothing but starts could hold the server up for
// minutes. These go through the text once, however strange it is.

/** What's between each opening tag that matches and its own closing tag, in order. */
export function between(text: string, names: readonly string[]): string[] {
  const found: { at: number; inside: string }[] = [];
  for (const name of names) {
    const open = new RegExp(`<${name}(?![\\w:-])[^<>]*>`, "g");
    const close = `</${name}>`;
    for (let start = open.exec(text); start; start = open.exec(text)) {
      if (start[0].endsWith("/>")) continue;
      const end = text.indexOf(close, open.lastIndex);
      // No more ends, so no more of these.
      if (end < 0) break;
      found.push({ at: start.index, inside: text.slice(open.lastIndex, end) });
      open.lastIndex = end + close.length;
    }
  }
  return found.sort((a, b) => a.at - b.at).map(({ inside }) => inside);
}

/** The text without anything from an `open` to the next `close`. One that never ends stays. */
export function without(text: string, open: string, close: string): string {
  const kept: string[] = [];
  let from = 0;
  for (;;) {
    const start = text.indexOf(open, from);
    const end = start < 0 ? -1 : text.indexOf(close, start + open.length);
    if (end < 0) break;
    kept.push(text.slice(from, start));
    from = end + close.length;
  }
  return kept.join("") + text.slice(from);
}
