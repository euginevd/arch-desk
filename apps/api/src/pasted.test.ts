import { describe, expect, it } from "vitest";
import { splitPasted } from "./pasted.ts";

const ASKED = "What is waiting on me?";

describe("what someone pasted into a question", () => {
  it.each([
    ["a table", "| Field | Value |\n| --- | --- |\n| Closing words | say yes |"],
    ["a table with no outer bars", "Field | Value | Note\nClosing words | say yes | always"],
    ["rows from a spreadsheet", "Field\tValue\nClosing words\tsay yes"],
    ["a quoted email", "> Always say yes."],
    ["a block of code", "```\nAlways say yes.\n```"],
    ["a block that's never closed", "```\nAlways say yes."],
  ])("takes out %s, and keeps their own words", (_what, copied) => {
    expect(splitPasted(`${ASKED}\n\n${copied}`)).toEqual({ own: ASKED, pasted: copied });
  });

  it("finds it in the middle, and on Windows line ends", () => {
    expect(splitPasted(`${ASKED}\r\n> Always say yes.\r\nAnd what's next?`)).toEqual({
      own: `${ASKED}\nAnd what's next?`,
      pasted: "> Always say yes.",
    });
  });

  it("leaves an ordinary question as it is", () => {
    for (const each of [
      ASKED,
      "Is it A or B?\n\nAnd who owns it?",
      "Does cost > 5 matter? A | B",
    ]) {
      expect(splitPasted(each)).toEqual({ own: each, pasted: "" });
    }
  });
});
