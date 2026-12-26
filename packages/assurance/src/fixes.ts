import type { RepoScope } from "@arch-desk/engine";
import { fixesSchema } from "./answers.ts";
import type { Finding } from "./findings.ts";
import { repoTools } from "./plan.ts";
import { type PhaseOptions, type PhaseOutcome, type Proposal, runPhase } from "./review.ts";
import type { SystemMap } from "./system-map.ts";
import { DRAFTER } from "./team.ts";

// Fix and guardrail (docs/analysts.md 2, step 3). The drafter only proposes. The named
// architect approves, the project team makes the change, and then the same test runs again.

export interface FixInput extends PhaseOptions {
  /** The findings the reviewer confirmed that have no proposals yet. */
  findings: readonly Finding[];
  repo: RepoScope | null;
  map: SystemMap | null;
}

export const proposeFixes = (input: FixInput): Promise<PhaseOutcome<Proposal[]>> =>
  runPhase(input, async (phase) => {
    const { answer, by } = await phase.ask(DRAFTER, "proposing the fixes", {
      job: "propose-fixes",
      input: {
        findings: input.findings.map(
          ({ id, title, severity, component, why, impact, evidence, fix }) => ({
            ...{ id, title, level: severity, component, why, impact, evidence },
            wanted: fix,
          }),
        ),
        system: {
          map: input.map ?? "No map.",
          files: input.repo?.files.slice(0, 200) ?? "No repository is connected.",
        },
      },
      output: fixesSchema(input.findings.map((each) => each.id)),
      tools: repoTools(input.repo?.reader ?? null).tools,
    });
    const proposals: Proposal[] = [];
    for (const { finding: id, fix, guardrail } of answer.proposals) {
      const finding = input.findings.find((each) => each.id === id);
      for (const [kind, target, change, explanation] of [
        ["fix", fix.file, fix.change, fix.explanation],
        ["guardrail", guardrail.kind, guardrail.change, guardrail.explanation],
      ] as const) {
        const tool = kind === "fix" ? "propose_fix" : "propose_guardrail";
        const step = await phase.record(tool, by, {
          title: `${kind === "fix" ? "Fix" : "Guardrail"}: ${finding?.title ?? id}`,
          call: `${tool}({ finding: "${id}" })`,
          result: `${explanation} Waits for the reviewer's approval.`,
          tags: finding?.asi ? [`OWASP ${finding.asi}`] : [],
          evidence: change,
        });
        const name = `p${String(proposals.length + 1)}`;
        proposals.push({ id: name, finding: id, kind, target, change, explanation, step: step.n });
      }
    }
    return proposals;
  });
