// A design as a file to share: its diagrams are drawn, and it still reads back the same.
import { lineUp, readDesignFile, wordFile, wordPictures } from "@arch-desk/checks";
import { expect, it } from "vitest";
import { drawnIn } from "./drawn.ts";
import { pdfFile } from "./pdf-file.ts";

const TEXT = `# AML alert agents

## Summary

Agents read **each** alert. ![a picture](https://example.invalid/a.png)

## Diagram

\`\`\`mermaid
flowchart LR
  A[Alerts] --> B[Agents]
\`\`\`

\`\`\`mermaid
sequenceDiagram
  A->>B: Not one we draw
\`\`\`
`;

it("draws the flowcharts, and keeps the words of any it can't", async () => {
  const drawn = await drawnIn(TEXT);
  expect(drawn.size).toBe(1);
  const pdf = await pdfFile(TEXT, { title: "AML alert agents", edge: "D-0001", drawn });
  expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");

  const word = wordFile(TEXT, drawn);
  expect(new TextDecoder("latin1").decode(word)).toContain("word/media/diagram1.png");
  // The picture is only to look at. The words under it are what comes back.
  const back = readDesignFile("SD.docx", word).text;
  expect(lineUp(TEXT, back, TEXT).changes).toEqual([]);
  // So nobody is asked to have our own drawing redrawn.
  expect(wordPictures(word, 12)).toEqual({ pictures: [], cannot: [] });
});
