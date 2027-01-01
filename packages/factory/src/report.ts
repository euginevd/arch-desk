import { type GateFinding, type GateResult, GATES } from "./gates.ts";

// What the gate found, in words someone outside the team can read.

const count = (n: number, one: string, many = `${one}s`) => `${String(n)} ${n === 1 ? one : many}`;
/** Text from a repository, so it can't turn into a link, a picture or a table of its own. */
const plain = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .replace(/[\\`*_[\]<>|!#]/g, "\\$&")
    .trim();

const MOST = 50;
const table = (findings: readonly GateFinding[]) => [
  "| Level | What | Where | What to do |",
  "| --- | --- | --- | --- |",
  ...findings
    .slice(0, MOST)
    .map(
      (each) =>
        `| ${each.level} | ${plain(each.title)} (${plain(each.rule)}) | ${plain(each.where)} | ${plain(each.detail)} |`,
    ),
  ...(findings.length > MOST ? ["", `And ${String(findings.length - MOST)} more.`] : []),
];

export const gateSays = ({ passed, problem, findings }: GateResult): string => {
  if (problem) return "Couldn't finish";
  const high = findings.filter(({ level }) => level === "high").length;
  if (!passed) return `Failed: ${count(high, "high finding")}`;
  return findings.length ? `Passed, with ${count(findings.length, "thing")} to look at` : "Passed";
};

export function gateReport(given: {
  name: string;
  commit: string | null;
  on: Date;
  gates: readonly GateResult[];
}): string {
  const { gates } = given;
  const failed = gates.filter(({ passed }) => !passed);
  const high = gates.flatMap(({ findings }) => findings.filter(({ level }) => level === "high"));
  return [
    `# Security gate: ${plain(given.name)}`,
    "",
    failed.length
      ? `**Stopped.** ${high.length ? `${count(high.length, "high finding")} to fix before release.` : "A scan couldn't finish, so nobody can say it's safe."}`
      : "**Passed.** Nothing found that should stop a release.",
    "",
    `Checked on ${given.on.toISOString().slice(0, 10)}${given.commit ? `, at commit ${given.commit.slice(0, 12)}` : ""}.`,
    "",
    "| Check | Result | What it covered |",
    "| --- | --- | --- |",
    ...gates.map(
      (each) =>
        `| ${GATES[each.gate]} | ${gateSays(each)} | ${plain(each.problem ?? each.covered)} |`,
    ),
    ...gates
      .filter(({ findings }) => findings.length)
      .flatMap((each) => ["", `## ${GATES[each.gate]}`, "", ...table(each.findings)]),
    "",
    "## What this doesn't tell you",
    "",
    "The scans find known problems and common mistakes. They don't test a running system, and a pass doesn't mean there's nothing to find.",
    "",
  ].join("\n");
}
