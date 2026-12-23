/**
 * npm run evals:page
 *
 * Writes evals/check.html: every test design with its planted problems beside it, for a person to
 * check. It's one file that works offline. Run it after a test design or one of its rules changes.
 */
import { writeFileSync } from "node:fs";
import { buildCheckPage, checkDesigns, loadDesigns, loadEvalRules } from "../evals/src/index.ts";

const { rules, problems } = await loadEvalRules();
const designs = loadDesigns({ heldBack: "include" });
const wrong = [...problems, ...checkDesigns(designs, rules)];
if (wrong.length) {
  console.error(wrong.join("\n"));
  process.exit(1);
}
writeFileSync(new URL("../evals/check.html", import.meta.url), buildCheckPage(designs, rules));
console.log(`Wrote evals/check.html (${designs.length} designs).`);
