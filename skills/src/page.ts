import type { SavedReview } from "@arch-desk/architecture";
import { DESIGN_RESULT_LABEL, type Finding } from "@arch-desk/schemas";

// The draft as Markdown, for people. Its words come from a model that read the design, so nothing
// in them can become a link, a picture or a heading.

const plain = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`*_[\]<>|#~]/g, "\\$&");
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const agent = (ref: string) => capital((ref.split("@")[0] ?? ref).replace("-", " "));
const bullets = (items: string[], none: string) =>
  items.length ? items.map((each) => `- ${each}`).join("\n") : none;

const NOT_SIGNED =
  "> This is a draft. Nothing here is approved. A named architect signs it in the arch-desk web app.";

function rulesLine({ rules }: SavedReview): string {
  const at = rules.commit
    ? `commit ${rules.commit.slice(0, 12)} on ${plain(rules.branch ?? "")}`
    : `a folder with no version, read on ${rules.loadedAt.slice(0, 10)}`;
  return `${plain(rules.source)}, ${at}. ${String(rules.count)} rules, fingerprint ${rules.fingerprint.slice(0, 12)}.`;
}

export function recordPage(review: SavedReview): string {
  const { design, draft, findings } = review;
  const open = findings.filter((each) => each.status === "open");
  return `# Draft decision record: ${plain(design.name)}

${NOT_SIGNED}

**Drafted result:** ${DESIGN_RESULT_LABEL[draft.result]}

${plain(draft.summary)}

## Open points

${bullets(
  draft.openPoints.map((each) =>
    each.kind === "gap"
      ? plain(each.text)
      : `${plain(each.findingId)}: ${each.kind === "disagreement" ? "The AI reviewers disagree. " : ""}${plain(each.text)}`,
  ),
  "None.",
)}

## Conditions

${bullets(
  draft.conditions.map(
    (each) => `${plain(each.text)} Owner: ${plain(each.owner)}. Due ${each.dueOn}.`,
  ),
  "None.",
)}

## Findings

${
  findings.length
    ? `${String(open.length)} open. The details are in [findings.md](findings.md).\n\n| Finding | Level | Rule | Status |\n| --- | --- | --- | --- |\n${findings
        .map(
          (each) =>
            `| ${plain(each.id)}: ${plain(each.title)} | ${each.level} | ${each.rule} | ${each.status} |`,
        )
        .join("\n")}`
    : "None."
}

## Trade-offs

${bullets(
  draft.tradeOffs.map(
    (each) => `${plain(each.option)}${each.chosen ? " (chosen)" : ""}: ${plain(each.why)}`,
  ),
  "None were named.",
)}

## Versions

- Design: version ${String(design.version)}, from ${design.files.map(plain).join(", ")}. Fingerprint ${design.sha256.slice(0, 12)}.
- Rules: ${rulesLine(review)}
- Agents: ${review.agents.map((each) => each.ref).join(", ")}.
- Model: ${review.models.map(plain).join(", ")}, as the coding agent reported it.
- Drafted: ${draft.draftedAt}, with ${plain(review.madeWith.tool)}.
`;
}

const evidence = ({ evidence }: Pick<Finding, "evidence">) =>
  evidence.kind === "quoted"
    ? `Quoted: "${plain(evidence.quote)}"`
    : `Worked out: ${plain(evidence.reasoning)}`;

export function findingsPage(review: SavedReview): string {
  const each = review.findings.map(
    (finding) => `## ${plain(finding.id)}: ${plain(finding.title)}

- **Level:** ${finding.level}
- **Status:** ${finding.status}
- **Rule:** ${finding.rule}
- **Where:** ${plain(finding.where)}
- **Evidence:** ${evidence(finding)}
- **Why it matters:** ${plain(finding.why)}
- **Fix:** ${plain(finding.fix)}
- **Raised by:** ${finding.raisedBy.map(agent).join(", ")}
${
  finding.reasons.length > 1
    ? `\nWhat each one said:\n\n${finding.reasons
        .map((r) => `- ${agent(r.agent)}, ${r.level}: ${plain(r.why)} ${evidence(r)}`)
        .join("\n")}\n`
    : ""
}`,
  );
  return `# Findings: ${plain(review.design.name)}

${NOT_SIGNED}

${each.join("\n") || "The architects checked every rule and found no problems.\n"}`;
}
