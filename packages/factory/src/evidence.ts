import { createHash } from "node:crypto";
import type { MustHave } from "./agents.ts";
import { type GateResult, GATES, mustsIn } from "./gates.ts";
import { gateSays } from "./report.ts";
import type { TestResult } from "./sandbox.ts";
import type { Used } from "./steps.ts";

// The record of one release, for the approver and for audit: who or what wrote each change, what was
// tested, what the gates found, who approved what, and what the app is made of.

export interface Evidence {
  app: string;
  design: string;
  /** Who signed the design, and when. */
  signed: { by: string; on: string };
  /** A fingerprint of each document the build worked from. */
  intent: string;
  spec: string;
  /** The exact commit that was checked. */
  commit: string;
  checkedAt: string;
  startedBy: string;
  changes: {
    n: number;
    title: string;
    tries: number;
    commit: string;
    /** Who read it before it was merged, when someone had to. */
    readBy: string | null;
    why: string[];
  }[];
  history: { commit: string; by: string; what: string }[];
  musts: (MustHave & { shown: boolean })[];
  tests: TestResult[];
  gates: GateResult[];
  /** What the agents used. */
  used: Used[];
  /** The list of parts, in the CycloneDX format. Null when it couldn't be made. */
  parts: string | null;
  /** Filled in when a person approves the release. */
  approved: { by: string; at: string; commit: string } | null;
}

export const fingerprint = (text: string) => createHash("sha256").update(text).digest("hex");

export const mustsShown = (musts: readonly MustHave[], tests: readonly TestResult[]) => {
  const shown = mustsIn(tests);
  return musts.map((each) => ({ ...each, shown: shown.includes(each.n) }));
};

const cell = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_[\]<>|]/g, "\\$&");

/** What's still missing before it can be approved. Empty: it's complete. */
export const gapsIn = (pack: Evidence): string[] => [
  ...pack.gates.flatMap((each) => (each.passed ? [] : [`${GATES[each.gate]} hasn't passed.`])),
  ...pack.musts.flatMap(({ n, shown }) => (shown ? [] : [`No test shows must-have ${String(n)}.`])),
  ...(pack.parts ? [] : ["The list of parts couldn't be made."]),
  ...(pack.changes.length ? [] : ["There are no changes."]),
];

/** The same record as a document to read or file. */
export function evidenceText(pack: Evidence): string {
  const used = new Map<string, { input: number; output: number }>();
  for (const { agent, model, input, output } of pack.used) {
    const was = used.get(`${agent} on ${model}`) ?? { input: 0, output: 0 };
    used.set(`${agent} on ${model}`, { input: was.input + input, output: was.output + output });
  }
  return [
    `# Evidence pack: ${cell(pack.app)}`,
    "",
    `- **Design:** ${pack.design}, signed by ${cell(pack.signed.by)} on ${pack.signed.on}`,
    `- **Started by:** ${cell(pack.startedBy)}`,
    `- **Commit:** ${pack.commit}`,
    `- **Checked:** ${pack.checkedAt}`,
    `- **Approved:** ${pack.approved ? `${cell(pack.approved.by)}, ${pack.approved.at}, at commit ${pack.approved.commit}` : "Not yet"}`,
    `- **Intent:** SHA-256 ${pack.intent}`,
    `- **Spec:** SHA-256 ${pack.spec}`,
    "",
    "## Gates",
    "",
    "| Gate | Result | What it covered |",
    "| --- | --- | --- |",
    ...pack.gates.map(
      (each) =>
        `| ${GATES[each.gate]} | ${gateSays(each)} | ${cell(each.problem ?? each.covered)} |`,
    ),
    "",
    "## Findings",
    "",
    ...(pack.gates.some(({ findings }) => findings.length)
      ? pack.gates.flatMap(({ findings }) =>
          findings.map(
            (each) =>
              `- **${each.level}:** ${cell(each.title)}, ${cell(each.where)}. ${cell(each.detail)}`,
          ),
        )
      : ["None."]),
    "",
    "## Must-haves",
    "",
    ...pack.musts.map(
      ({ n, text, shown }) =>
        `${String(n)}. ${cell(text)} ${shown ? "**Shown by a test.**" : "**Not shown.**"}`,
    ),
    "",
    "## Tests",
    "",
    ...pack.tests.map(({ name, ok }) => `- ${ok ? "Passed" : "Failed"}: ${cell(name)}`),
    "",
    "## Changes",
    "",
    "| Change | Tries | Read by a person |",
    "| --- | --- | --- |",
    ...pack.changes.map(
      (each) =>
        `| ${String(each.n)}. ${cell(each.title)} | ${String(each.tries)} | ${each.readBy ? `${cell(each.readBy)}: ${cell(each.why.join(" "))}` : "With the release"} |`,
    ),
    "",
    "## Who wrote what",
    "",
    ...pack.history.map(
      ({ commit, by, what }) => `- ${commit.slice(0, 12)} ${cell(by)}: ${cell(what)}`,
    ),
    "",
    "## AI used",
    "",
    ...[...used].map(
      ([who, { input, output }]) => `- ${who}: ${String(input)} tokens in, ${String(output)} out`,
    ),
    "",
  ].join("\n");
}
