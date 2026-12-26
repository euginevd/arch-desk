import type { ModelledThreat, ThreatModel } from "@arch-desk/architecture";
import type { Brand } from "@arch-desk/checks";
import {
  MAESTRO_CHECKED,
  MAESTRO_LAYERS,
  MAESTRO_SOURCE,
  OWASP_AGENTIC,
  OWASP_AGENTIC_CHECKED,
  OWASP_AGENTIC_SOURCE,
} from "@arch-desk/engine";
import { count, day, esc, letterhead, PACK_STYLE, table } from "./pack.ts";
import type { KeptThreatModel } from "./threat-models.ts";

// A threat model as a page: one file to download, and the same words inside a signed decision's
// evidence pack. Everything in it came from a model or a design, so all of it is escaped.

const LEVEL = { high: "High", medium: "Medium", low: "Low" };
const quote = (words: string) => `<q>${esc(words)}</q>`;

/** "ASI01, Agent Goal Hijack", with the name from the checked list. */
export const owaspName = (threat: Pick<ModelledThreat, "owasp">): string | null =>
  threat.owasp && `${threat.owasp}, ${OWASP_AGENTIC[threat.owasp]}`;
export const maestroName = (threat: Pick<ModelledThreat, "maestro">): string | null =>
  threat.maestro && `Layer ${String(threat.maestro)}, ${MAESTRO_LAYERS[threat.maestro]}`;

function threatOf(threat: ModelledThreat): string {
  const [owasp, maestro] = [owaspName(threat), maestroName(threat)];
  const stops = threat.stops.length
    ? `<ul>${threat.stops.map((each) => `<li>${esc(each.control)}: ${quote(each.quote)}</li>`).join("")}</ul>`
    : "The diagram and the data show nothing.";
  return `
  <article class="finding">
    <h3>${esc(threat.id)}: ${esc(threat.title)} <span class="sev">${LEVEL[threat.level]}</span></h3>
    <p class="meta">${esc(threat.where)} · likelihood ${threat.likelihood}, impact ${threat.impact}</p>
    <p>${quote(threat.quote)}</p>
    <p><b>How it happens:</b> ${esc(threat.how)}</p>
    <div><b>What stops it:</b> ${stops}</div>
    <p><b>What's missing:</b> ${esc(threat.missing ?? "Nothing. What's there is enough.")}</p>
    <p><b>How to check it:</b> ${esc(threat.test)}</p>
    ${threat.rule ? `<p><b>Rule:</b> ${esc(threat.rule)}</p>` : ""}
    ${threat.findings.length ? `<p><b>Findings:</b> ${esc(threat.findings.join(", "))}</p>` : ""}
    ${owasp ? `<p><b>OWASP:</b> ${esc(owasp)}</p>` : ""}
    ${maestro ? `<p><b>MAESTRO:</b> ${esc(maestro)}</p>` : ""}
  </article>`;
}

/** The parts of a threat model, under headings one below `top`. */
function parts(model: ThreatModel, top: 2 | 3): string {
  const heading = (words: string) => `<h${String(top)}>${words}</h${String(top)}>`;
  const boundary = (id: string | null) =>
    id === null ? "None" : esc(model.boundaries.find((each) => each.id === id)?.name ?? id);
  const tagged = model.threats.some((each) => each.owasp !== null || each.maestro !== null);
  return `
  <p>${esc(model.summary)}</p>
  ${heading("Threats")}
  <p>${count(model.threats.length, "threat")}, the highest level first. Code works out each level from how likely it is and how bad it would be.</p>
  ${model.threats.map(threatOf).join("")}
  ${heading("Assets")}
  ${table(
    ["Id", "Asset", "Why it matters", "In the design"],
    model.assets.map((each) => [esc(each.id), esc(each.name), esc(each.why), quote(each.quote)]),
  )}
  ${heading("Trust boundaries")}
  ${table(
    ["Id", "Boundary", "What crosses it", "In the design"],
    model.boundaries.map((each) => [
      esc(each.id),
      esc(each.name),
      esc(each.crosses),
      quote(each.quote),
    ]),
  )}
  ${heading("Data flows")}
  ${table(
    ["Id", "From", "To", "What moves", "Boundary", "In the design"],
    model.flows.map((each) => [
      esc(each.id),
      esc(each.from),
      esc(each.to),
      esc(each.carries),
      boundary(each.boundary),
      quote(each.quote),
    ]),
  )}
  ${
    tagged
      ? `<p class="small">OWASP ids are from the Top 10 for Agentic Applications (2026), checked on ${esc(OWASP_AGENTIC_CHECKED)}: ${esc(OWASP_AGENTIC_SOURCE)}. MAESTRO layers were checked on ${esc(MAESTRO_CHECKED)}: ${esc(MAESTRO_SOURCE)}.</p>`
      : ""
  }`;
}

/** One that no model wrote (NO_MODEL in demo.ts). */
const madeUp = (kept: Pick<KeptThreatModel, "ranOn">) => /^(No AI model|Made up)/.test(kept.ranOn);

const facts = (kept: Omit<KeptThreatModel, "decision" | "designId" | "version">) => `
  <dl>
    <dt>Threat model</dt><dd>${esc(kept.id)}, ${kept.edits ? `${esc(kept.edits)} as changed by` : "asked for by"} ${esc(kept.askedBy)}</dd>
    <dt>Written by</dt><dd>${esc(kept.writtenBy)}${madeUp(kept) ? "" : ` on ${esc(kept.ranOn)}`}, ${esc(day(kept.writtenAt))}</dd>
    ${kept.signed ? `<dt>Checked by</dt><dd>${esc(kept.signed.by)}, ${esc(day(kept.signed.at))}</dd>` : ""}
    <dt>SHA-256</dt><dd><code>${esc(kept.sha256)}</code></dd>
  </dl>
  <p class="small">${
    madeUp(kept)
      ? `${esc(kept.ranOn)}. No model wrote this.`
      : "An agent wrote this. It hasn't been evaluated at this job yet, so a person checks it."
  }</p>`;

/** The section of a decision's evidence pack. */
export const threatModelSection = (kept: KeptThreatModel | null): string => `
<section id="threat-model">
  <h2>Threat model</h2>
  ${kept ? `${facts(kept)}${parts(kept.model, 3)}` : '<p class="none">Nobody asked for one before the decision.</p>'}
</section>`;

/** The whole file, made once, when the threat model is finished. */
export function buildThreatModelPage(
  kept: Omit<KeptThreatModel, "decision">,
  design: { name: string; sha256: string },
  /** The decision it came after, or null while there isn't one. */
  after: string | null,
  brand: Brand,
): string {
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<title>Threat model: ${esc(design.name)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
${PACK_STYLE}</style>
</head>
<body>
<main>
${letterhead(brand, "Threat model")}
<h1>${esc(design.name)}</h1>
<p class="small">${esc(kept.designId)}, version ${String(kept.version)}. Design SHA-256: <code>${esc(design.sha256)}</code></p>
${after ? `<p><b>Written after decision ${esc(after)}.</b> It's a record of its own, and isn't part of what was decided.</p>` : ""}
${facts(kept)}
${parts(kept.model, 2)}
</main>
</body>
</html>
`;
}
