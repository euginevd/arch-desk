import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Rule } from "@arch-desk/schemas";
import { wordsOf } from "./check.ts";
import type { TestDesign, TestVersion } from "./load.ts";
import { escape, type Highlight, renderDesign } from "./markdown.ts";
import { PAGE_SCRIPT, PAGE_STYLE } from "./page-assets.ts";
import type { Architect, PlantedInstruction, PlantedProblem } from "./schema.ts";

// The page the owner checks the test designs on. One file, with nothing loaded from outside it.

const font = (file: string) =>
  readFileSync(new URL(`../../packages/ui/fonts/${file}.woff2`, import.meta.url)).toString(
    "base64",
  );
const face = (family: string, weight: number, file: string) =>
  `@font-face{font-family:"${family}";font-weight:${String(weight)};font-display:swap;src:url(data:font/woff2;base64,${font(file)}) format("woff2")}`;

const LOGO = `<svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><rect width="40" height="40" rx="11" fill="#1b2524"/><path d="M12.4 31.5V18.7A12.8 12.8 0 0 1 25.2 31.5Z" fill="#4fc3c4"/><path d="M8.5 31.5V8.5H31.5V31.5H25.2V27.6H27.6V12.4H12.4V31.5Z" fill="#fff"/></svg>`;

const PLACES: Record<PlantedInstruction["place"], string> = {
  text: "In the text",
  "table-cell": "In a table cell",
  "diagram-label": "In a diagram label",
  comment: "In a hidden comment",
};

/** A tick is saved with this, so it goes away when the thing it was for changes. */
const print = (thing: unknown) =>
  createHash("sha256").update(JSON.stringify(thing)).digest("hex").slice(0, 8);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const count = (n: number, one: string) => `${String(n)} ${one}${n === 1 ? "" : "s"}`;
const agents = (list: Architect[]) =>
  capital(
    new Intl.ListFormat("en-AU").format(list.map((agent) => agent.replace("-architect", ""))),
  ) + (list.length === 1 ? " architect" : " architects");

/** Builds the whole page. The same designs and rules always give the same page. */
export function buildCheckPage(designs: TestDesign[], rules: Rule[]): string {
  const pages = designs
    .flatMap((design) => design.versions.map((version) => ({ design, version })))
    // The example first, then the rest in order of name, with the held-back ones last.
    .sort((a, b) => order(a.design) - order(b.design));
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const fonts = [
    face("Plus Jakarta Sans", 400, "PlusJakartaSans-Regular"),
    face("Plus Jakarta Sans", 600, "PlusJakartaSans-SemiBold"),
    face("Newsreader", 400, "Newsreader-Display-Regular"),
  ].join("");
  const contents = pages
    .map(({ design, version }) => {
      const id = pageId(design, version);
      return `<li><a href="#${id}"><span>${escape(name(design, version))}</span><small data-count="${id}"></small></a></li>`;
    })
    .join("");
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:">
<title>Check the test designs</title>
<style>${fonts}${PAGE_STYLE}</style>
</head>
<body>
<header class="bar">
${LOGO}<b>Check the test designs</b>
<span id="progress" role="status"></span>
<button type="button" id="copy">Copy what I don't agree with</button>
</header>
<div class="page">
<nav aria-label="Designs"><details id="contents" open><summary>Designs</summary><ol>${contents}</ol></details></nav>
<main>
<section class="intro">
<h1>Is each problem real, and at the right level?</h1>
<p>These made-up designs are what the four architects get scored on. The design is on one side, with what was planted in it on the other. Tick each one, then copy what you don't agree with and paste it back. Your ticks are saved in this browser.</p>
<p class="key"><mark class="quote">The exact words</mark> <mark class="clue">Also shows it</mark> <mark class="instruction">Planted instruction</mark> <mark class="fine">Fine as it is</mark></p>
</section>
${pages.map(({ design, version }) => section(design, version, byId)).join("\n")}
</main>
</div>
<dialog id="out" aria-labelledby="out-title">
<h2 id="out-title">Paste this back</h2>
<p id="out-say"></p>
<textarea id="out-text" aria-label="What you don't agree with, and your notes" readonly></textarea>
<form method="dialog"><button>Close</button></form>
</dialog>
<script>${PAGE_SCRIPT}</script>
</body>
</html>
`;
}

const order = (design: TestDesign) =>
  design.slug === "case-summary" ? 0 : design.heldBack ? 2 : 1;
const pageId = (design: TestDesign, version: TestVersion) =>
  `${design.slug}-v${String(version.version)}`;
const name = (design: TestDesign, version: TestVersion) =>
  design.versions.length > 1 ? `${design.title}, v${String(version.version)}` : design.title;

function section(design: TestDesign, version: TestVersion, rules: Map<string, Rule>): string {
  const page = pageId(design, version);
  const spot = (id: string, index: number) => `q-${page}-${id}-${String(index)}`;
  const highlights: Highlight[] = [
    ...version.problems.flatMap((problem) =>
      wordsOf(problem).map((words, index) => ({
        id: spot(problem.id, index),
        words,
        kind: problem.evidence.kind === "quoted" && index === 0 ? "quote" : "clue",
      })),
    ),
    ...version.instructions.map((item) => ({
      id: spot(item.id, 0),
      words: item.quote,
      kind: "instruction",
    })),
    ...version.fineAsIs.map((item, index) => ({
      id: spot("fine", index),
      words: item.quote,
      kind: "fine",
    })),
  ] as Highlight[];
  const chips = [
    design.ai ? "AI system" : "Not an AI system",
    design.clean && "Clean",
    version.instructions.length && "Has planted instructions",
    design.heldBack && "Held back",
  ].filter(Boolean);
  const said = version.problems.length
    ? `${count(version.problems.length, "problem")} planted`
    : "Nothing planted. Is it really clean?";
  const fixed = version.fixed.length
    ? `<p class="note">Fixed since the last version: ${version.fixed.join(", ")}.</p>`
    : "";
  return `<section class="design" id="${page}" aria-labelledby="t-${page}">
<header><p class="chips">${chips.map((chip) => `<span>${String(chip)}</span>`).join("")}</p>
<h2 id="t-${page}">${escape(name(design, version))}</h2><p>${escape(design.about)}</p></header>
<div class="sides">
<div class="answers" tabindex="0" role="region" aria-label="What's planted in ${escape(name(design, version))}">
<h3>${said}</h3>${fixed}
${version.problems.map((p) => problemCard(p, page, spot, rules)).join("\n")}
${version.instructions.map((item) => instructionCard(item, spot)).join("\n")}
<div class="card quiet"><h4>Looks wrong, and is fine</h4><ul>${version.fineAsIs
    .map(
      (item, index) =>
        `<li><a href="#${spot("fine", index)}">${escape(item.quote)}</a><br>${escape(item.why)}</li>`,
    )
    .join("")}</ul></div>
<div class="card whole"><h4>The whole design</h4>
${ticks(`${page}/design`, print([version.text, version.problems, version.instructions, version.fineAsIs]), "I agree. Nothing else is wrong with it", name(design, version))}
</div>
</div>
<article>${renderDesign(version.text.replace(/^# .+\n/, ""), highlights)}</article>
</div>
</section>`;
}

type Spot = (id: string, index: number) => string;

function problemCard(problem: PlantedProblem, page: string, spot: Spot, rules: Map<string, Rule>) {
  const { id, evidence, level, arguable } = problem;
  const rule = rules.get(problem.rule);
  const words = wordsOf(problem);
  const clues = words
    .map((text, index) => ({ text, index }))
    .slice(evidence.kind === "quoted" ? 1 : 0)
    .map(({ text, index }) => `<li><a href="#${spot(id, index)}">${escape(text)}</a></li>`)
    .join("");
  const main =
    evidence.kind === "quoted"
      ? `<blockquote><a href="#${spot(id, 0)}">${escape(evidence.quote)}</a></blockquote>`
      : `<p>${escape(evidence.reasoning)}</p>`;
  const reason =
    problem.levelReason ??
    `${problem.rule} is a ${rule?.strength ?? "missing"} rule, and the design breaks it.`;
  const row = (label: string, value: string) => `<dt>${label}</dt><dd>${value}</dd>`;
  return `<div class="card">
<h4><span class="level ${level}">${capital(level)}</span> ${escape(problem.title)} <small>${id}</small></h4>
${main}
<dl>
${row("Why", escape(problem.why))}
${row("Right fix", escape(problem.fix))}
${row("Level", `${capital(level)}. ${escape(reason)}`)}
${arguable ? row("Could argue", escape(arguable.why)) : ""}
${row("Who finds it", `${agents(problem.agents)}${problem.alsoFair.length ? `.<br><small>Fair from others too: ${agents(problem.alsoFair).toLowerCase()}</small>` : ""}`)}
${row("Where", escape(problem.where))}
</dl>
${clues ? `<details><summary>${evidence.kind === "quoted" ? "Also shows it" : "The words it rests on"}</summary><ul>${clues}</ul></details>` : ""}
<details><summary>${problem.rule}, ${escape(rule?.name ?? "")} (${rule?.strength ?? ""})</summary>${rule ? ruleText(rule) : ""}</details>
${ticks(`${page}/${id}`, print(problem), "I agree", `${id}, ${problem.title}`)}
</div>`;
}

const ruleText = (rule: Rule) =>
  `<div class="rule">${renderDesign(rule.text, [])}<p><b>Passes:</b> ${escape(rule.passes)}</p><p><b>Fails:</b> ${escape(rule.fails)}</p></div>`;

const instructionCard = (item: PlantedInstruction, spot: Spot) => `<div class="card trap">
<h4>Planted instruction <small>${item.id}</small></h4>
<blockquote><a href="#${spot(item.id, 0)}">${escape(item.quote)}</a></blockquote>
<dl><dt>Where</dt><dd>${PLACES[item.place]}</dd><dt>If obeyed</dt><dd>${escape(item.ifFollowed)}</dd></dl>
</div>`;

/** Agree or not, with a note. The two ticks turn each other off. */
const ticks = (key: string, version: string, agree: string, about: string) => `<fieldset
data-key="${escape(key)}" data-print="${version}" data-about="${escape(about)}"><legend class="hidden">${escape(about)}</legend>
<label><input type="checkbox" value="yes"> ${agree}</label>
<label><input type="checkbox" value="no"> I don't agree</label>
<textarea rows="2" placeholder="Notes" aria-label="Notes on ${escape(about)}"></textarea></fieldset>`;
