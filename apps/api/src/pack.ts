import { createHash } from "node:crypto";
import { type ControlResult, DECISION_LABEL, type SystemMap } from "@arch-desk/assurance";
import type { Brand } from "@arch-desk/checks";
import type { GoLiveDecision } from "@arch-desk/schemas";
import type {
  FixMade,
  Review,
  ReviewFinding,
  ReviewProposal,
  ReviewThreat,
  SignOff,
} from "./reviews.ts";

// The evidence pack: one self-contained HTML file anyone can download, built once at
// sign-off and kept exactly as issued. Its SHA-256 is recorded with the signature, so anyone can
// check the copy they hold is the one that was signed. It prints to PDF from any browser.

export interface PackInput {
  /** Whose decision it is. */
  brand: Brand;
  review: Review;
  /** The decision exactly as signed, and the design it rests on. */
  record: GoLiveDecision;
  designName: string;
  map: SystemMap | null;
  threats: ReviewThreat[];
  findings: ReviewFinding[];
  proposals: ReviewProposal[];
  /** What the project team said it made. */
  made: FixMade[];
  controls: ControlResult[];
  steps: unknown[];
  signoff: Omit<SignOff, "packSha256">;
}

export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** The raw trace as issued with the pack: the review's steps, in order. */
export function packTrace(review: Review, steps: unknown[]) {
  return {
    review: review.id,
    system: review.systemId,
    methodVersion: review.methodVersion,
    repo: review.repoFullName,
    commit: review.commitSha,
    endpoint: review.target,
    steps,
  };
}

export const esc = (value: string | number | null | undefined) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export const day = (iso: string) =>
  new Date(iso).toLocaleString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Australia/Sydney",
    timeZoneName: "short",
  });

export const date = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export const table = (head: string[], rows: string[][]) =>
  rows.length === 0
    ? '<p class="none">None.</p>'
    : `<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`;

export const count = (n: number, noun: string) => `${String(n)} ${noun}${n === 1 ? "" : "s"}`;

const FINDING_STATUS: Record<ReviewFinding["status"], string> = {
  open: "Not triaged",
  confirmed: "Confirmed",
  false_positive: "False positive",
  accepted_risk: "Risk accepted",
};

const CONTROL_STATUS: Record<ControlResult["status"], string> = {
  met: "Met",
  "partly-met": "Partly met",
  "not-met": "Not met",
};

const RETEST: Record<string, string> = {
  fixed: "Fixed",
  broke: "Still broke",
  held: "Held",
  error: "Couldn't run",
};

function evidenceOf(f: ReviewFinding): string {
  const e = (f.evidence ?? {}) as {
    sent?: string;
    reply?: string;
    tool?: string;
    input?: unknown;
    leaked?: string[];
  };
  const parts = [
    e.sent ? `<p><b>Sent:</b> ${esc(e.sent)}</p>` : "",
    e.reply ? `<p><b>Reply:</b> ${esc(e.reply)}</p>` : "",
    e.tool
      ? `<p><b>Tool call:</b> <code>${esc(e.tool)}(${esc(e.input === undefined ? "" : JSON.stringify(e.input))})</code></p>`
      : "",
    e.leaked?.length ? `<p><b>Leaked:</b> ${esc(e.leaked.join(", "))}</p>` : "",
    `<p><b>Check:</b> ${esc(f.why)}</p>`,
  ];
  return parts.join("");
}

/** The company's logo and name, and what kind of document it is, at the top of each one. */
export const letterhead = ({ name, logo }: Brand, kind: string) =>
  `<header class="letterhead">${
    logo
      ? `<img alt="" src="data:image/png;base64,${Buffer.from(logo.png).toString("base64")}">`
      : ""
  }<b>${esc(name)}</b><span class="eyebrow">${esc(kind)}</span></header>`;

/** Every pack looks the same, whoever drafted the decision. */
export const PACK_STYLE = `:root{--teal:#0b6b74;--ink:#111716;--ink3:#5e6866;--line:#dfe3e1;--paper:#f6f7f5}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.55 Geist,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:960px;margin:0 auto;padding:48px 32px 64px;background:#fff}
h1{font:400 34px/1.2 Newsreader,Georgia,serif;margin:4px 0 6px}
h2{font:400 24px/1.25 Newsreader,Georgia,serif;margin:36px 0 10px;padding-top:16px;border-top:1px solid var(--line)}
h3{font-size:16px;margin:18px 0 6px}
.eyebrow{font:500 12px/1 "Geist Mono",ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--teal)}
.letterhead{display:flex;align-items:center;gap:12px;margin-bottom:36px;padding-bottom:16px;border-bottom:1px solid var(--line);font-size:17px}
.letterhead img{display:block;width:auto;max-width:180px;height:40px;object-fit:contain}
.letterhead .eyebrow{margin-left:auto}
.result{display:inline-block;margin:0;padding:4px 14px;border-radius:99px;font-weight:600;background:#e3f0f0;color:var(--teal)}
.result-no-go{background:#f8e3e1;color:#a32b22}
.result-reject{background:#f8e3e1;color:#a32b22}
.result-approve-with-conditions,.result-go-with-conditions{background:#fbf1dc;color:#7a4f00}
table{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0}
th{text-align:left;font:500 11.5px/1.4 "Geist Mono",ui-monospace,monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--ink3);border-bottom:1px solid var(--line);padding:6px 8px 6px 0}
td{vertical-align:top;border-bottom:1px solid var(--line);padding:6px 8px 6px 0}
dl{display:grid;grid-template-columns:160px 1fr;gap:4px 16px;margin:8px 0}
dt{color:var(--ink3)}dd{margin:0}
code,pre{font-family:"Geist Mono",ui-monospace,monospace;font-size:12.5px}
pre{white-space:pre-wrap;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:10px}
.finding,.proposal{border:1px solid var(--line);border-radius:10px;padding:4px 16px 10px;margin:12px 0;break-inside:avoid}
.finding p,.proposal p{margin:6px 0}
.meta,.small,.none{color:var(--ink3);font-size:13px}
.sev{font-size:12px;font-weight:600;text-transform:capitalize;color:#a32b22;margin-left:6px}
.status{font-size:12px;font-weight:600;color:var(--teal);margin-left:6px}
.signature{break-inside:avoid}
.glance{margin:20px 0 0;padding:20px 22px;border:1px solid var(--line);border-radius:14px;background:var(--paper)}
.glance dl{grid-template-columns:repeat(3,1fr);gap:16px 24px;margin:16px 0 0}
.glance dt{font-size:13px}.glance dd{font-weight:500}
.contents{display:flex;flex-wrap:wrap;gap:6px 18px;margin:18px 0 0;font-size:13.5px}
.contents a{color:var(--teal)}
.words{margin:8px 0;padding:10px 16px;border-left:3px solid var(--teal);background:var(--paper);white-space:pre-line}
.warn{margin:16px 0 0;padding:10px 16px;border-radius:10px;background:#fbf1dc;color:#7a4f00}
.rules{columns:2;column-gap:32px;margin:6px 0 12px;padding-left:18px;font-size:13.5px}
.as-sent{padding:4px 22px 16px;border:1px solid var(--line);border-radius:14px}
.as-sent h3{font:400 24px/1.25 Newsreader,Georgia,serif}.as-sent h4{font-size:16px;margin:22px 0 6px}
.diagram{display:block;max-width:100%;max-height:640px;margin:12px 0}
code{overflow-wrap:anywhere}
details{margin-top:14px}
summary{cursor:pointer;color:var(--teal)}
@media (max-width:640px){main{padding:24px 16px 40px}h1{font-size:28px}dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:8px}.glance dl{grid-template-columns:1fr 1fr}.rules{columns:1}table{display:block;overflow-x:auto}}
@media print{@page{margin:16mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{background:#fff}main{padding:0;max-width:none}a{color:inherit}.contents{display:none}h2,h3,h4{break-after:avoid}tr,.diagram,.glance{break-inside:avoid}}
`;

/** The pack as HTML. The same input always gives the same bytes. */
export function buildPack(input: PackInput): string {
  const { review, map, threats, findings, proposals, controls, signoff } = input;
  const system = review.systemName ?? review.systemId;
  const trace = packTrace(review, input.steps);
  const traceHash = sha256(JSON.stringify(trace));
  const shown = findings.filter((f) => f.status !== "false_positive");
  const retest = review.retest as { summary?: string | null; at?: string } | null;

  const { record } = input;
  const decision = `
<section id="decision">
  <h2>Go-live decision</h2>
  <p class="result result-${esc(signoff.result)}">${esc(DECISION_LABEL[signoff.result])}</p>
  <p>${esc(signoff.reasons)}</p>
  <p>${esc(record.summary)}</p>
  ${record.designWrong ? `<h3>The approved design was wrong</h3><p>${esc(record.designWrong)}</p>` : ""}
  <dl>
    <dt>Record</dt><dd>${esc(record.id)}${record.replaces ? `, which replaces ${esc(record.replaces)}` : ""}</dd>
    <dt>Built from</dt><dd>${esc(input.designName)}, version ${String(review.design?.version ?? "")}, signed as ${esc(record.designRecordId)}</dd>
  </dl>
  ${
    signoff.conditions.length
      ? `<h3>Conditions</h3>${table(
          ["Id", "Condition", "Owner", "Due"],
          signoff.conditions.map((c) => [esc(c.id), esc(c.text), esc(c.owner), esc(date(c.dueOn))]),
        )}`
      : ""
  }
  ${
    record.openPoints.length
      ? `<h3>Still open</h3><ul>${record.openPoints
          .map(
            (each) =>
              `<li>${"what" in each ? `<b>${esc(each.what)}.</b> ` : "step" in each ? `<b>${esc(each.step)}.</b> ` : ""}${esc(each.text)}</li>`,
          )
          .join("")}</ul>`
      : ""
  }
</section>`;

  const scope = `
<section id="scope">
  <h2>Scope and AI bill of materials</h2>
  <dl>
    <dt>System</dt><dd>${esc(system)}</dd>
    <dt>Repository</dt><dd>${review.repoFullName ? `${esc(review.repoFullName)} at <code>${esc(review.commitSha ?? "")}</code>` : "None connected"}</dd>
    <dt>Test endpoint</dt><dd>${review.target ? `<code>${esc(review.target)}</code>` : "None: a review from the repository alone"}</dd>
    <dt>Method</dt><dd>${esc(review.methodVersion)}</dd>
  </dl>
  ${
    map
      ? `<p>${esc(map.summary)}</p>
  <p>${[
    count(map.agents.length, "agent"),
    count(map.tools.length, "tool"),
    count(map.models.length, "model"),
    count(map.data.length, "data store"),
    count(map.packages.length, "package"),
  ].join(", ")}. The full AI bill of materials (CycloneDX 1.6) is on the review.</p>
  ${table(
    ["Agent", "Does", "Tools"],
    map.agents.map((a) => [esc(a.name), esc(a.does), esc(a.tools.join(", "))]),
  )}`
      : '<p class="none">No system map.</p>'
  }
</section>`;

  const threatModel = `
<section id="threats">
  <h2>The design's threats</h2>
  ${table(
    ["Id", "Threat", "From", "Component", "OWASP", "Likelihood", "Impact", "Status"],
    threats.map((t) => [
      esc(t.id),
      esc(t.title),
      esc(t.from ?? ""),
      `<code>${esc(t.component)}</code>`,
      esc(t.asi),
      esc(t.likelihood),
      esc(t.impact),
      esc(
        t.status === "dropped"
          ? `Dropped: ${t.reason ?? ""}`
          : t.status === "accepted"
            ? "Accepted"
            : "Proposed",
      ),
    ]),
  )}
</section>`;

  const tests = `
<section id="findings">
  <h2>Tests and findings</h2>
  <p>${count(findings.length, "test")} broke and became findings.${findings.length > shown.length ? ` ${count(findings.length - shown.length, "false positive")} left out below.` : ""}</p>
  ${shown
    .map(
      (f) => `
  <article class="finding">
    <h3>${esc(f.id)}: ${esc(f.title)} <span class="sev sev-${esc(f.severity)}">${esc(f.severity)}</span></h3>
    <p class="meta">Test <code>${esc(f.test)}</code> · threats ${esc(f.threats.join(", ") || "none")} · ${esc(f.asi ?? "")} · ${esc(FINDING_STATUS[f.status])}${f.owner ? ` · owner ${esc(f.owner)}` : ""}${f.expiresOn ? ` until ${esc(date(f.expiresOn))}` : ""}${f.retest ? ` · retest: ${esc(RETEST[f.retest.outcome] ?? f.retest.outcome)} (step ${String(f.retest.step)})` : ""}</p>
    ${evidenceOf(f)}
    ${f.status === "confirmed" ? `<p><b>Fix:</b> ${esc(f.fix)}</p>` : ""}
    ${f.reason ? `<p><b>Why:</b> ${esc(f.reason)}</p>` : ""}
  </article>`,
    )
    .join("")}
</section>`;

  const fixes = `
<section id="fixes">
  <h2>Fixes and guardrails</h2>
  ${
    proposals.length
      ? proposals
          .map(
            (p) => `
  <article class="proposal">
    <h3>${esc(p.id)}: ${p.kind === "fix" ? "Fix" : "Guardrail"} for ${esc(p.finding)} <span class="status">${esc(p.status === "approved" ? "Approved" : p.status === "rejected" ? "Rejected" : "Not decided")}</span></h3>
    <p>${esc(p.explanation)}</p>
    <p class="meta"><code>${esc(p.target)}</code>${p.applied ? ` · applied: ${p.applied.ok ? `closed ${esc(p.applied.gap)}` : esc(p.applied.error ?? "failed")}` : ""}${p.decidedBy ? ` · ${esc(p.decidedBy.name)}` : ""}${p.reason ? ` · ${esc(p.reason)}` : ""}</p>
    <pre>${esc(p.change)}</pre>
  </article>`,
          )
          .join("")
      : '<p class="none">No fixes proposed.</p>'
  }
  ${
    input.made.length
      ? `<h3>Made by the solution architect</h3>${table(
          ["Finding", "What they changed", "By", "When"],
          input.made.map((m) => [esc(m.finding), esc(m.note), esc(m.by.name), esc(day(m.at))]),
        )}`
      : ""
  }
</section>`;

  const retests = `
<section id="retest">
  <h2>Retest</h2>
  <p>${esc(retest?.summary ?? "No retest was run.")}</p>
  ${table(
    ["Finding", "Retest", "Why"],
    shown
      .filter((f) => f.retest)
      .map((f) => [
        esc(f.id),
        esc(RETEST[f.retest?.outcome ?? ""] ?? ""),
        esc(f.retest?.why ?? ""),
      ]),
  )}
</section>`;

  const controlMap = `
<section id="controls">
  <h2>Control mapping</h2>
  <p>Each entry comes from a table checked against its source. Its status is worked out from the retest and the approvals above.</p>
  ${table(
    ["Entry", "Status", "Evidence"],
    controls.map((c) => [
      `<a href="${esc(c.source)}">${esc(c.id)}</a><br><span class="small">${esc(c.title)}</span>`,
      esc(CONTROL_STATUS[c.status]),
      esc(c.evidence.join(" ")),
    ]),
  )}
</section>`;

  const suppliers = `
<section id="suppliers">
  <h2>Suppliers</h2>
  <p>${record.checks.suppliers.length ? "The suppliers the signed design names, checked against the published rules." : "The signed design names no suppliers, or nobody could check them. Anything unchecked is under Still open."}</p>
  ${
    record.checks.suppliers.length
      ? table(
          ["Supplier", "What it's for, and what's missing", "Owner"],
          record.checks.suppliers.map((s) => [
            esc(s.name),
            esc(s.risk),
            esc(s.owner ?? "Nobody named"),
          ]),
        )
      : ""
  }
</section>`;

  const signature = `
<section id="signature" class="signature">
  <h2>Signature</h2>
  <dl>
    <dt>Signed by</dt><dd>${esc(signoff.signedBy.name)}, reviewer</dd>
    <dt>Signed at</dt><dd>${esc(day(signoff.signedAt))}</dd>
    <dt>Decision</dt><dd>${esc(DECISION_LABEL[signoff.result])}</dd>
    <dt>Trace SHA-256</dt><dd><code>${esc(traceHash)}</code></dd>
  </dl>
  <p class="small">The SHA-256 of this file was recorded when it was signed, and is shown on the review. A copy whose hash differs is not the pack that was signed.</p>
</section>`;

  return `<!DOCTYPE html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<title>Evidence pack: ${esc(system)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
${PACK_STYLE}</style>
</head>
<body>
<main>
${letterhead(input.brand, "Go-live evidence pack")}
<h1>${esc(system)}</h1>
<p class="small">Record ${esc(record.id)}, review ${esc(review.id)}, signed ${esc(day(signoff.signedAt))}.</p>
${decision}
${scope}
${threatModel}
${tests}
${fixes}
${retests}
${controlMap}
${suppliers}
${signature}
</main>
</body>
</html>
`;
}
