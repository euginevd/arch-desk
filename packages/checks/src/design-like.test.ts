import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { looksLikeDesign } from "./design-like.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

/** A made-up handbook, whose chapter names use a design's words in sentences. */
const HANDBOOK = `# Safe systems handbook

${[
  "Design security into every layer of your work",
  "Know what data you are really protecting",
  "Who does what when things go wrong",
  "Why most programs stall in year two",
  "Twelve questions to ask your board",
]
  .map((chapter) => `## ${chapter}\n\n${"Start small, and write down what you learn. ".repeat(20)}`)
  .join("\n\n")}

## Security

See chapter one.
`;

it("knows every example design for one", () => {
  const files = ["evals/designs", "examples"].flatMap((folder) =>
    readdirSync(`${root}${folder}`, { recursive: true, encoding: "utf8" })
      .filter((path) => path.endsWith("design.md"))
      .map((path) => `${root}${folder}/${path}`),
  );
  expect(files.length).toBeGreaterThan(15);
  expect(files.filter((path) => !looksLikeDesign(readFileSync(path, "utf8")))).toEqual([]);
});

it("knows one in someone's own layout, one that says it is, and plain notes", () => {
  const own = `# Claims portal\n\n## Background\n\nClaims come by phone.\n\n## Proposed solution\n\nA web portal.\n\n## Integration points\n\nThe claims core.\n\n## Team\n\nSix people.`;
  expect(looksLikeDesign(own)).toBe(true);
  expect(looksLikeDesign(HANDBOOK.replace("Safe systems handbook", "Solution design: Hub"))).toBe(
    true,
  );
  expect(looksLikeDesign("A portal for claims. It reads the claims system.")).toBe(true);
});

it("doubts a handbook, even one that talks about design and security", () => {
  expect(looksLikeDesign(HANDBOOK)).toBe(false);
});
