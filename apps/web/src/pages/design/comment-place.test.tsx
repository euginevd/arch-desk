import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { designSections, letters, placeOf } from "../../../../../packages/checks/src";
import { lettersOf, pickedIn, rangeOf } from "./comment-place";
import { Markdown } from "./Markdown";

// The page and the server have to agree on which words are which. The server's own code is used here.

const TEXT = [
  "Alerts stay in **Sydney**, at the [bank](https://bank.example) café.",
  "",
  "1. Names go to the model.",
  "2. Names are kept in Sydney.",
  "",
  "| Store | Region |",
  "| --- | --- |",
  "| S3 | Sydney |",
  "",
  "```mermaid",
  "flowchart LR",
  "  A[Sydney] --> B",
  "```",
  "",
  "Sydney again.",
].join("\n");

function open(drawn = true) {
  const { container } = render(
    <div>
      <h3>Data</h3>
      <Markdown text={TEXT} drawn={drawn} />
    </div>,
  );
  return container.firstElementChild ?? container;
}
/** Selects from the first letter of `from` to the last of `to`, where they first come up. */
function select(element: Element, from: string, to = from): Range {
  const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let started = false;
  for (let node = words.nextNode() as Text | null; node; node = words.nextNode() as Text | null) {
    if (!started && node.data.includes(from)) {
      range.setStart(node, node.data.indexOf(from));
      started = true;
    }
    if (started && node.data.includes(to)) {
      range.setEnd(node, node.data.indexOf(to) + to.length);
      break;
    }
  }
  return range;
}

describe("words someone selects", () => {
  it("are found again by the server, and marked in the same place", () => {
    const element = open();
    const sections = designSections(`## Data\n\n${TEXT}`, {});
    for (const [from, to, quote] of [
      ["stay", "Sydney", "stay in Sydney"],
      ["bank", "café", "bank (https://bank.example) café"],
      ["model", "Names are", "model. Names are"],
      ["S3", "Sydney", "S3 Sydney"],
      ["Data", "Alerts", "Data Alerts"],
      ["Sydney again.", undefined, "Sydney again."],
    ] as const) {
      const picked = pickedIn(element, select(element, from, to));
      expect(picked?.quote).toBe(quote);
      const place = placeOf(sections, { heading: "Data", ...picked, quote } as never);
      expect(place, quote).toMatchObject({ section: "s-1", changed: false });
      const marked = rangeOf(element, quote, place.nth ?? -1);
      expect(letters(String(marked)), quote).toBe(letters(quote));
    }
  });

  it("are whole words, even when the drag starts inside one", () => {
    const element = open();
    expect(pickedIn(element, select(element, "ay", "Syd"))?.quote).toBe("stay in Sydney");
  });

  it("are told from the same words elsewhere in the section", () => {
    const element = open();
    const cell = element.querySelector("td:last-child");
    const range = document.createRange();
    range.selectNodeContents(cell ?? element);
    const picked = pickedIn(element, range);
    expect(picked).toMatchObject({ quote: "Sydney" });
    const sections = designSections(`## Data\n\n${TEXT}`, {});
    const place = placeOf(sections, { heading: "Data", ...picked } as never);
    // Once in the first line, once in the list, then this one. The diagram's isn't counted.
    expect(place.nth).toBe(2);
    expect(rangeOf(element, "Sydney", 2)?.startContainer.parentElement).toBe(cell);
    expect(rangeOf(element, "Sydney", 3)?.startContainer.textContent).toBe("Sydney again.");
    expect(rangeOf(element, "Sydney", 4)).toBeNull();
  });

  it("are nothing in a diagram, or with no letters in them", () => {
    const element = open();
    for (const [shown, diagram] of [
      [element, "svg"],
      [open(false), "pre"],
    ] as const) {
      const range = document.createRange();
      range.selectNodeContents(shown.querySelector(diagram) ?? shown);
      expect(pickedIn(shown, range)).toBeNull();
    }
    expect(rangeOf(element, "...", 0)).toBeNull();
    expect(lettersOf("É-2, ﬁ").letters).toBe(letters("É-2, ﬁ"));
  });
});
