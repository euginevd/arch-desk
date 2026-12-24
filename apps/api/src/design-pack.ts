import { DESIGN_RESULT_LABEL, type Finding } from "@arch-desk/schemas";
import type { DecisionRecord } from "@arch-desk/schemas";
import { agentLabel } from "./board.ts";
import type {
  AuditEntry,
  DesignReview,
  DesignVersion,
  EditEntry,
  ExceptionView,
} from "./designs.ts";
import type { Origin } from "./origin.ts";
import { count, date, day, esc, PACK_STYLE, table } from "./pack.ts";
import { threatModelSection } from "./threat-model-page.ts";
import type { KeptThreatModel } from "./threat-models.ts";

// The evidence pack for a signed design decision: one self-contained HTML file, built once at
// signing and kept exactly as issued, the same way the go-live pack is (pack.ts). It holds the
// design as it was reviewed, so anyone can check a quote or work out the fingerprint again.

export interface DesignPackInput {
  /** Whose decision it is. */
  company: string;
  record: DecisionRecord;
  /** The issued record's fingerprint. */
  sha256: string;
  design: DesignVersion;
  review: DesignReview;
  /** Set when the review was made in a coding agent, not here. */
  origin: Origin | null;
  exceptions: readonly ExceptionView[];
  /** The threat model locked with this decision, or null when nobody asked for one. */
  threatModel: KeptThreatModel | null;
  edits: readonly EditEntry[];
  /** Up to and including the signature. */
  audit: readonly AuditEntry[];
}

const STATUS: Record<Finding["status"], string> = {
  open: "Open",
  fixed: "Fixed",
  accepted: "Accepted",
};
const SEVERITY = { high: "High", medium: "Medium", low: "Low" };

/** What each action in the log means. One that isn't here is shown as it is. */
export const ACTION_LABEL: Record<string, string> = {
  "design.confirm": "Said the version is correct",
  "design.submit": "Submitted a version",
  "design.text-deleted": "Deleted a version's text",
  "design.message": "Wrote a message",
  "design.messages-deleted": "Deleted old messages",
  "design.comment": "Commented on the design",
  "design.comment-reply": "Replied to a comment",
  "design.comment-resolved": "Resolved a comment",
  "design.comment-reopened": "Opened a comment again",
  "design.comments-deleted": "Deleted old comments",
  "review.load": "Loaded a review from a coding agent",
  "review.carry-on": "Carried on a stopped review",
  "finding.claim-fixed": "Said a finding is fixed",
  "finding.unclaim-fixed": "Took back that a finding is fixed",
  "finding.ask": "Asked an agent about a finding",
  "finding.mark": "Marked a finding right or wrong",
  "finding.accept": "Accepted a finding until a date",
  "miss.record": "Recorded a missed problem",
  "threat-model.ask": "Asked for a threat model",
  "threat-model.write": "Wrote a threat model",
  "threat-model.lock": "Locked the threat model with the decision",
  "exception.extend": "Extended an exception",
  "exception.ask-fix": "Asked for the fix",
  "decision.edit": "Edited the draft",
  "decision.send-back": "Sent the design back",
  "decision.sign": "Signed the decision",
  "decision.reject": "Rejected the design",
  "decision.pack": "Kept the evidence pack",
};
const PART_LABEL: Record<string, string> = {
  summary: "summary",
  conditions: "conditions",
  openPoints: "open points",
  tradeOffs: "trade-offs",
};
export const partLabels = (parts: readonly string[]) =>
  parts.map((part) => PART_LABEL[part] ?? part);

function findingOf(finding: Finding, exceptions: readonly ExceptionView[]): string {
  const { evidence } = finding;
  const exception = exceptions.find((each) => each.id === finding.exceptionId);
  return `
  <article class="finding">
    <h3>${esc(finding.id)}: ${esc(finding.title)} <span class="sev">${SEVERITY[finding.level]}</span> <span class="status">${STATUS[finding.status]}</span></h3>
    <p class="meta">Rule ${esc(finding.rule)} · ${esc(finding.where)} · raised by ${esc(finding.addedBy?.name ?? finding.raisedBy.join(", "))}</p>
    <p><b>${evidence.kind === "quoted" ? "Quoted" : "Worked out"}:</b> ${esc(evidence.kind === "quoted" ? evidence.quote : evidence.reasoning)}</p>
    <p><b>Why:</b> ${esc(finding.why)}</p>
    <p><b>Fix:</b> ${esc(finding.fix)}</p>
    ${finding.fixedAt ? `<p><b>Found fixed:</b> ${esc(day(finding.fixedAt))}</p>` : ""}
    ${exception ? `<p><b>Accepted</b> by ${esc(exception.acceptedBy.name)} until ${esc(date(exception.endsOn))} (${esc(exception.id)}): ${esc(exception.reason)}</p>` : ""}
  </article>`;
}

/** The pack as HTML. The same input always gives the same bytes. */
export function buildDesignPack(input: DesignPackInput): string {
  const { record, design, review, origin, exceptions, threatModel, edits, audit } = input;
  const { signature, versions } = record;
  if (!signature) throw new Error("Only a signed decision has a pack");
  const { rules } = versions;
  const name = esc(record.designName);
  const source =
    design.source.kind === "repo"
      ? `${esc(design.source.repo)} at <code>${esc(design.source.commit)}</code>`
      : esc(design.source.files.join(", "));
  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<title>Evidence pack: ${name}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
${PACK_STYLE}</style>
</head>
<body>
<main>
<p class="eyebrow">${esc(input.company)} · Evidence pack</p>
<h1>${name}</h1>
<p class="small">Decision ${esc(record.id)} on version ${String(versions.design)}, signed ${esc(day(signature.at))}.</p>
${
  origin
    ? `<p id="origin"><b>From a coding agent.</b> ${esc(origin.says)}${origin.rulesNote ? ` <b>${esc(origin.rulesNote)}</b>` : ""}</p>
`
    : ""
}
<section id="decision">
  <h2>Decision</h2>
  <p class="result">${esc(DESIGN_RESULT_LABEL[record.result])}</p>
  <p>${esc(record.summary)}</p>
  <p><b>Reasons:</b> ${esc(signature.reasons)}</p>
  <h3>Conditions</h3>
  ${table(
    ["Condition", "Owner", "Due"],
    record.conditions.map((c) => [esc(c.text), esc(c.owner), esc(date(c.dueOn))]),
  )}
  <h3>Open points</h3>
  ${table(
    ["Point"],
    record.openPoints.map((point) => [esc(point.text)]),
  )}
  <h3>Trade-offs</h3>
  ${table(
    ["Option", "Chosen", "Why"],
    record.tradeOffs.map((t) => [esc(t.option), t.chosen ? "Yes" : "No", esc(t.why)]),
  )}
</section>

<section id="findings">
  <h2>Findings</h2>
  <p>${count(record.findings.length, "finding")}. Each one is fixed, accepted until a set date, or open at a level that can be signed.</p>
  ${record.findings.map((finding) => findingOf(finding, exceptions)).join("")}
</section>
${threatModelSection(threatModel)}

<section id="versions">
  <h2>What was used</h2>
  <dl>
    <dt>Design</dt><dd>${esc(record.designId)}, version ${String(versions.design)}, submitted by ${esc(design.submittedBy.name)} on ${esc(day(record.submittedAt))}</dd>
    <dt>Source</dt><dd>${source}</dd>
    <dt>Rules</dt><dd>${esc(rules.source)}${rules.version ? `, version ${String(rules.version)}` : ""}${rules.commit ? `, commit <code>${esc(rules.commit)}</code>` : ""}</dd>
    ${origin ? `<dt>Made in</dt><dd>${esc(origin.tool)} ${esc(origin.toolVersion)}, a coding agent, as version ${String(origin.version)} there. Loaded by ${esc(origin.loadedBy)} on ${esc(day(origin.loadedAt))}</dd>` : ""}
${
  versions.systems
    ? `    <dt>List of systems</dt><dd>Version ${String(versions.systems.version)}, ${count(versions.systems.count, "system")}</dd>
`
    : ""
}    <dt>Agents</dt><dd>${esc(versions.agents.join(", "))}</dd>
    <dt>Models</dt><dd>${esc(versions.models.join(", "))}</dd>
    <dt>Draft written by</dt><dd>${esc(record.draftedBy)} on ${esc(day(record.draftedAt))}</dd>
    ${record.replaces ? `<dt>Replaces</dt><dd>${esc(record.replaces)}</dd>` : ""}
  </dl>
  ${table(
    ["Agent", "Step", "Model", "Finished"],
    review.tasks.map((task) => [
      esc(agentLabel(task.agent)),
      esc(task.step),
      esc(task.model),
      esc(task.finishedAt ? day(task.finishedAt) : "Not finished"),
    ]),
  )}
</section>

<section id="edits">
  <h2>Edits to the draft</h2>
  ${table(
    ["Who", "When", "What changed"],
    edits.map((edit) => [
      esc(edit.by),
      esc(day(edit.at)),
      esc(partLabels(Object.keys(edit.before)).join(", ")),
    ]),
  )}
</section>

<section id="audit">
  <h2>Audit trail</h2>
  ${table(
    ["When", "Who", "What", "Detail"],
    audit.map((entry) => [
      esc(day(entry.at)),
      esc(entry.by ?? "The engine"),
      esc(ACTION_LABEL[entry.action] ?? entry.action),
      `<code>${esc(JSON.stringify(entry.detail))}</code>`,
    ]),
  )}
</section>

<section id="design">
  <h2>The design as it was reviewed</h2>
  <p class="small">SHA-256 of this text: <code>${esc(design.sha256)}</code></p>
  <pre>${esc(design.text)}</pre>
</section>

<section id="signature" class="signature">
  <h2>Signature</h2>
  <dl>
    <dt>Signed by</dt><dd>${esc(signature.by.name)}, named architect</dd>
    <dt>Signed at</dt><dd>${esc(day(signature.at))}</dd>
    <dt>Decision</dt><dd>${esc(DESIGN_RESULT_LABEL[record.result])}</dd>
    <dt>Record SHA-256</dt><dd><code>${esc(input.sha256)}</code></dd>
    <dt>Design SHA-256</dt><dd><code>${esc(design.sha256)}</code></dd>
  </dl>
  <p class="small">The SHA-256 of this file was recorded when it was signed, and is shown on the decision. A copy with a different one isn't the pack that was signed.</p>
</section>
</main>
</body>
</html>
`;
}
