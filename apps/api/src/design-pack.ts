import { verdictsIn } from "@arch-desk/architecture";
import type { Brand, Drawn } from "@arch-desk/checks";
import { DESIGN_RESULT_LABEL, type Finding, type Rule } from "@arch-desk/schemas";
import type { DecisionRecord } from "@arch-desk/schemas";
import { agentLabel } from "./board.ts";
import { onlyBuiltIn } from "./built-in.ts";
import { designHtml } from "./design-html.ts";
import type {
  AuditEntry,
  DesignReview,
  DesignVersion,
  EditEntry,
  ExceptionView,
} from "./designs.ts";
import type { Origin } from "./origin.ts";
import { count, date, day, esc, letterhead, PACK_STYLE, table } from "./pack.ts";
import { threatModelSection } from "./threat-model-page.ts";
import type { KeptThreatModel } from "./threat-models.ts";

// The evidence pack for a signed design decision: one self-contained HTML file, built once at
// signing and kept exactly as issued, the same way the go-live pack is (pack.ts). It holds the
// design as it was reviewed, so anyone can check a quote or work out the fingerprint again.

/** An earlier decision on the same design: sent back, rejected or replaced by a later one. */
export interface EarlierVersion {
  id: string;
  version: number;
  status: string;
  by: string;
  at: string;
  reasons: string | null;
}

export interface DesignPackInput {
  /** Whose decision it is. */
  brand: Brand;
  record: DecisionRecord;
  /** The issued record's fingerprint. */
  sha256: string;
  design: DesignVersion;
  review: DesignReview;
  /** Set when the review was made in a coding agent, not here. */
  origin: Origin | null;
  exceptions: readonly ExceptionView[];
  /** The rules it was checked against, for their names. */
  rules: readonly Pick<Rule, "id" | "name">[];
  /** What was decided on this design before, the oldest first. */
  earlier: readonly EarlierVersion[];
  /** A picture of each diagram in the design. */
  drawn: Drawn;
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
  "factory.start": "Started a build in Software Factory",
  "factory.approve": "Approved the release of a build",
  "factory.release": "Released a build, with its evidence pack",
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

/** What an entry in the log is about, in words. The design is the same on every line, so it's left out. */
const DETAIL_LABEL: Record<string, string> = {
  decision: "decision",
  exception: "exception",
  finding: "finding",
  version: "version",
  replaces: "replaces",
  sha256: "SHA-256",
};
function detailOf({ detail }: AuditEntry): string {
  return Object.entries(detail)
    .filter(
      ([key, value]) =>
        key !== "design" &&
        value !== null &&
        value !== "" &&
        !(Array.isArray(value) && !value.length),
    )
    .map(([key, value]) => {
      if (
        key === "result" &&
        typeof value === "string" &&
        Object.hasOwn(DESIGN_RESULT_LABEL, value)
      )
        return esc(DESIGN_RESULT_LABEL[value as keyof typeof DESIGN_RESULT_LABEL]);
      const words = typeof value === "string" ? value : JSON.stringify(value);
      return `${esc(DETAIL_LABEL[key] ?? key)} ${key === "sha256" ? `<code>${esc(words)}</code>` : esc(words)}`;
    })
    .join(" · ");
}

const STEP: Record<string, string> = {
  plan: "Planned the review",
  join: "Joined the findings and drafted the decision",
};
const DECIDED: Record<DecisionRecord["result"], string> = {
  approve: "Approved",
  "approve-with-conditions": "Approved with conditions",
  "send-back": "Changes requested",
  reject: "Rejected",
};
const EARLIER: Record<string, string> = {
  "sent-back": "Changes requested",
  rejected: "Rejected",
  signed: "Approved",
  superseded: "Approved, then superseded",
};

/** Each rule once: broken if any reviewer found it so, then met, then not mentioned. */
function rulesChecked({ record, review, rules }: DesignPackInput): string {
  const verdicts = review.answers.map((each) => verdictsIn(each.checked));
  const broken = new Set(record.findings.map((each) => each.rule));
  const met = new Set(verdicts.flatMap((each) => each.met).filter((id) => !broken.has(id)));
  const silent = new Set(
    verdicts.flatMap((each) => each.unclear).filter((id) => !broken.has(id) && !met.has(id)),
  );
  const all = broken.size + met.size + silent.size;
  if (!all) return '<p class="none">The reviewers named no rules.</p>';
  const listed = (title: string, ids: ReadonlySet<string>) =>
    ids.size
      ? `<h3>${title}: ${String(ids.size)}</h3><ul class="rules">${[...ids]
          .map((id) => {
            const name = rules.find((each) => each.id === id)?.name;
            return `<li>${name ? `${esc(name)} <span class="small">${esc(id)}</span>` : esc(id)}</li>`;
          })
          .join("")}</ul>`
      : "";
  return `<p>The design was checked against ${count(all, "rule")}: ${String(broken.size)} with a finding, ${String(met.size)} met and ${String(silent.size)} it doesn't mention.</p>
  ${listed("With a finding", broken)}
  ${listed("Met", met)}
  ${listed("Not mentioned", silent)}
  ${silent.size ? "<p class=\"small\">A rule the design doesn't mention isn't a problem by itself, and may not apply.</p>" : ""}`;
}

/** The pack as HTML. The same input always gives the same bytes. */
export function buildDesignPack(input: DesignPackInput): string {
  const { record, design, review, origin, exceptions, threatModel, earlier, edits, audit } = input;
  const { signature, versions } = record;
  if (!signature) throw new Error("Only a signed decision has a pack");
  const { rules } = versions;
  const builtIn = onlyBuiltIn(versions.models);
  const open = record.findings.filter((each) => each.status === "open").length;
  /** Its heading and table, or nothing: what's empty is said once, in a line. */
  const part = (title: string, head: string[], rows: string[][]) =>
    rows.length ? `<h3>${title}</h3>${table(head, rows)}` : "";
  const none = [
    ...(record.conditions.length ? [] : ["conditions"]),
    ...(record.openPoints.length ? [] : ["open points"]),
    ...(record.tradeOffs.length ? [] : ["trade-offs"]),
  ];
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
${letterhead(input.brand, "Evidence pack")}
<h1>${name}</h1>
<p class="small">${esc(record.designId)}, version ${String(versions.design)}, submitted by ${esc(design.submittedBy.name)}</p>
<section class="glance" aria-label="At a glance">
  <p class="result result-${esc(record.result)}">${esc(DECIDED[record.result])}</p>
  <dl>
    <div><dt>Signed by</dt><dd>${esc(signature.by.name)}</dd></div>
    <div><dt>Signed</dt><dd>${esc(day(signature.at))}</dd></div>
    <div><dt>Decision record</dt><dd>${esc(record.id)}</dd></div>
    <div><dt>Conditions</dt><dd>${record.conditions.length ? String(record.conditions.length) : "None"}</dd></div>
    <div><dt>Open findings</dt><dd>${open ? String(open) : "None"}</dd></div>
    <div><dt>Rules</dt><dd>${rules.version ? `Version ${String(rules.version)}` : esc(rules.source)}</dd></div>
  </dl>
</section>
${
  builtIn
    ? `<p class="warn"><b>No AI model reviewed this design.</b> Built-in checks did. They look for a few known problems, not every rule.</p>
`
    : ""
}${
    origin
      ? `<p id="origin"><b>From a coding agent.</b> ${esc(origin.says)}${origin.rulesNote ? ` <b>${esc(origin.rulesNote)}</b>` : ""}</p>
`
      : ""
  }<nav class="contents" aria-label="Contents">
  <a href="#decision">Decision</a><a href="#findings">Findings</a><a href="#rules">Rules checked</a><a href="#threat-model">Threat model</a><a href="#history">History</a><a href="#design">The design</a><a href="#versions">What was used</a><a href="#signature">Signature</a>
</nav>

<section id="decision">
  <h2>Decision</h2>
  <h3>${esc(signature.by.name)}'s reasons</h3>
  <p class="words">${esc(signature.reasons)}</p>
  <h3>The summary they signed</h3>
  <p>${esc(record.summary)}</p>
  ${part(
    "Conditions",
    ["Condition", "Owner", "Due"],
    record.conditions.map((c) => [esc(c.text), esc(c.owner), esc(date(c.dueOn))]),
  )}
  ${part(
    "Open points",
    ["Point"],
    record.openPoints.map((point) => [esc(point.text)]),
  )}
  ${part(
    "Trade-offs",
    ["Option", "Chosen", "Why"],
    record.tradeOffs.map((t) => [esc(t.option), t.chosen ? "Yes" : "No", esc(t.why)]),
  )}
  ${none.length ? `<p class="none">No ${none.length > 1 ? `${none.slice(0, -1).join(", ")} or ${none.at(-1) ?? ""}` : (none[0] ?? "")}.</p>` : ""}
</section>

<section id="findings">
  <h2>Findings</h2>
  <p>${record.findings.length ? `${count(record.findings.length, "finding")}. Each one says whether it's fixed, accepted until a set date, or still open.` : "The reviewers raised none."}</p>
  ${record.findings.map((finding) => findingOf(finding, exceptions)).join("")}
</section>

<section id="rules">
  <h2>Rules checked</h2>
  ${rulesChecked(input)}
</section>
${threatModelSection(threatModel)}

<section id="history">
  <h2>History</h2>
  ${part(
    "Earlier decisions on this design",
    ["Version", "Decision", "By", "When", "Reasons"],
    earlier.map((each) => [
      String(each.version),
      `${esc(EARLIER[each.status] ?? each.status)} <span class="small">${esc(each.id)}</span>`,
      esc(each.by),
      esc(day(each.at)),
      esc(each.reasons),
    ]),
  )}
  <h3>Edits to the draft</h3>
  ${table(
    ["Who", "When", "What changed"],
    edits.map((edit) => [
      esc(edit.by),
      esc(day(edit.at)),
      esc(partLabels(Object.keys(edit.before)).join(", ")),
    ]),
  )}
  <h3>Audit trail</h3>
  ${table(
    ["When", "Who", "What", "Detail"],
    audit.map((entry) => [
      esc(day(entry.at)),
      esc(entry.by ?? "The engine"),
      esc(ACTION_LABEL[entry.action] ?? entry.action),
      detailOf(entry),
    ]),
  )}
</section>

<section id="design">
  <h2>The design as it was reviewed</h2>
  <div class="as-sent">
${designHtml(design.text, input.drawn)}
  </div>
  <details>
    <summary>The exact text, to check its fingerprint</summary>
    <p class="small">SHA-256 of this text: <code>${esc(design.sha256)}</code></p>
    <pre>${esc(design.text)}</pre>
  </details>
</section>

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
}<dt>Agents</dt><dd>${esc(versions.agents.join(", "))}</dd>
    <dt>Models</dt><dd>${esc(versions.models.join(", "))}</dd>
    <dt>Draft written by</dt><dd>${esc(record.draftedBy)} on ${esc(day(record.draftedAt))}</dd>
    ${record.replaces ? `<dt>Replaces</dt><dd>${esc(record.replaces)}</dd>` : ""}
  </dl>
  ${table(
    ["Agent", "What it did", "Model", "Finished"],
    review.tasks.map((task) => [
      esc(agentLabel(task.agent)),
      esc(STEP[task.step] ?? "Reviewed its part"),
      esc(task.model),
      esc(task.finishedAt ? day(task.finishedAt) : "Not finished"),
    ]),
  )}
</section>

<section id="signature" class="signature">
  <h2>Signature</h2>
  <dl>
    <dt>Signed by</dt><dd>${esc(signature.by.name)}, reviewer</dd>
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
