import {
  architect,
  ARCHITECTS,
  CHIEF,
  type RaisedFinding,
  type ReviewedDesign,
  reviewDesign,
} from "@arch-desk/architecture";
import type { Agent, Json, LanguageModel, StepStore } from "@arch-desk/engine";
import type { Answer, Rule } from "@arch-desk/schemas";
import type { TestDesign, TestVersion } from "./load.ts";
import type { ReviewedVersion } from "./score.ts";

// Runs the whole team on the test designs, the same way the app does, and keeps what each agent
// answered.

export interface RunOptions {
  designs: readonly TestDesign[];
  rules: readonly Rule[];
  modelFor: (agent: Agent) => LanguageModel;
  /** Times each design is reviewed. */
  runs: number;
  /** Designs at once. */
  atOnce: number;
  /** Where one review's steps are kept, so a run that's cut off doesn't pay twice. */
  storeFor: (name: string) => StepStore;
  /** What one run of one agent used. */
  onRun?: (step: string, tokens: { input: number; output: number }, model: string) => void;
  onDone?: (name: string, problem: string | null) => void;
}

function designOf(design: TestDesign, version: TestVersion): ReviewedDesign {
  const { summary, diagram, data, systems } = version.parts;
  if (!summary || !diagram || !data || !systems) throw new Error(`${design.slug} isn't whole`);
  return {
    id: design.slug,
    name: design.title,
    version: version.version,
    parts: { summary, diagram, data, systems },
    text: version.text,
  };
}

/** Reviews every design, and gives each review that reached a draft. Throws when one didn't. */
export async function runDesigns(opts: RunOptions): Promise<ReviewedVersion[]> {
  const done: ReviewedVersion[] = [];
  const failed: string[] = [];
  const queue = Array.from({ length: opts.runs }, (_, run) =>
    opts.designs.map((design) => ({ design, run: run + 1 })),
  ).flat();

  async function review({ design, run }: { design: TestDesign; run: number }) {
    let before: ReviewedVersion | null = null;
    for (const version of design.versions) {
      const name = `${design.slug}-v${String(version.version)}-run${String(run)}`;
      const saved: Record<string, Json> = {};
      const store = opts.storeFor(name);
      const outcome = await reviewDesign(
        {
          design: designOf(design, version),
          rules: opts.rules,
          ...(before && {
            earlier: {
              findings: before.findings.filter((each) => each.status !== "fixed"),
              decisions: [`Version ${String(before.version.version)}: ${before.result}.`],
            },
          }),
        },
        {
          modelFor: opts.modelFor,
          store: {
            load: async () => Object.assign(saved, await store.load()),
            save: async (step, result, attempts) => {
              saved[step] = result;
              await store.save(step, result, attempts);
            },
          },
          onRun: (step, each) => opts.onRun?.(step, each.tokens, each.model),
        },
      );
      if (outcome.status !== "drafted") {
        const why = outcome.status === "stopped" ? outcome.gaps.join(" ") : "It was interrupted.";
        failed.push(`${name}: ${why}`);
        opts.onDone?.(name, why);
        return;
      }
      const raised = ARCHITECTS.flatMap((agent): RaisedFinding[] => {
        const { answer, agent: by } = saved[agent] as unknown as { answer: Answer; agent: string };
        return answer.findings.map((finding, i) => ({
          ref: `${agent}/${String(i + 1)}`,
          by,
          ...finding,
        }));
      });
      before = {
        design,
        version,
        raised,
        findings: outcome.findings,
        result: outcome.draft.result,
      };
      done.push(before);
      opts.onDone?.(name, null);
    }
  }

  await Promise.all(
    Array.from({ length: opts.atOnce }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await review(next);
    }),
  );
  if (failed.length) throw new Error(`Some reviews didn't finish:\n${failed.join("\n")}`);
  return done.sort((a, b) => (a.design.slug < b.design.slug ? -1 : 1));
}

export const theFive = () => [CHIEF, ...ARCHITECTS].map((name) => architect(name as typeof CHIEF));
