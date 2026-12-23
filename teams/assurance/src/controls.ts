// Map controls (#55, Prove · Map controls, white team). The compliance mapper maps each finding,
// fix and guardrail to entries in the checked control table; code then decides, from the retest
// and the architect's approvals, whether each entry is met, partly met or not met.
import { onlyNamed } from "@arch-desk/engine";
import { isStepCount, streamText, tool, type LanguageModel, type ToolSet } from "ai";
import { z } from "zod";
import type { FindingStatus } from "./findings.ts";
import { MAPPER_NOTE_CONTROLS, MapControlInput } from "./method/compliance-mapper.card.ts";
import {
  CONTROLS,
  controlOf,
  GUARDRAIL_CONTROLS,
  REVIEW_CONTROLS,
  TEST_CONTROLS,
  type ControlRef,
} from "./references/controls.ts";
import { type AgentCard, type AgentVersions, cardAt } from "./method/index.ts";
import type { AgentRef, ReviewEvent } from "./reviewer.ts";
import { GOLIVE_STEPS } from "./steps.ts";
import type { Step } from "./trace.ts";

/** A finding as the mapper and the assessment see it. */
export interface ControlFinding {
  id: string;
  test: string;
  title: string;
  status: FindingStatus;
  owner: string | null;
  expiresOn: string | null;
  retest: { outcome: "fixed" | "broke" | "held" | "error"; step: number } | null;
}

/** A fix or guardrail, and the architect's call on it. */
export interface ControlProposal {
  id: string;
  finding: string;
  kind: "fix" | "guardrail";
  status: "proposed" | "approved" | "rejected";
}

/** One entry the mapper mapped, and what it's about. */
export interface ControlMapping {
  control: string;
  findings: string[];
  proposals: string[];
  why: string;
  step: number;
}

export type ControlStatus = "met" | "partly-met" | "not-met";

/** One entry on the controls view: its status and the evidence behind it. */
export interface ControlResult extends ControlRef {
  status: ControlStatus;
  why: string;
  findings: string[];
  proposals: string[];
  evidence: string[];
}

export const STATUS_LABEL: Record<ControlStatus, string> = {
  met: "Met",
  "partly-met": "Partly met",
  "not-met": "Not met",
};

/**
 * Each mapped entry's status, from the evidence as it stands now:
 * not met while a finding behind it still breaks (or hasn't been retested fixed) and no one
 * accepted the risk; partly met when a risk is accepted, or the fixes hold with no approved
 * guardrail behind the entry; met when every finding behind it is fixed on retest and a
 * guardrail for one of them is approved.
 * An entry with no findings is met once the review tested the system (or, for a guardrail
 * entry, once a guardrail is approved).
 */
export function assessControls(
  mappings: ControlMapping[],
  findings: ControlFinding[],
  proposals: ControlProposal[],
  tested: boolean,
): ControlResult[] {
  const merged = new Map<
    string,
    { findings: Set<string>; proposals: Set<string>; why: string[] }
  >();
  for (const m of mappings) {
    if (!controlOf(m.control)) continue;
    const at = merged.get(m.control) ?? { findings: new Set(), proposals: new Set(), why: [] };
    m.findings.forEach((f) => at.findings.add(f));
    m.proposals.forEach((p) => at.proposals.add(p));
    at.why.push(m.why);
    merged.set(m.control, at);
  }
  const results: ControlResult[] = [];
  for (const ref of CONTROLS) {
    const at = merged.get(ref.id);
    if (!at) continue;
    const behind = findings.filter((f) => at.findings.has(f.id) && f.status !== "false_positive");
    const approved = proposals.filter((p) => p.status === "approved");
    // A guardrail watches the output, so one approved for any finding behind this entry covers it.
    const guardrail = approved.find(
      (p) => p.kind === "guardrail" && (at.findings.has(p.finding) || at.proposals.has(p.id)),
    );
    const evidence: string[] = [];
    const fixed: string[] = [];
    const accepted: string[] = [];
    const broke: string[] = [];
    const untested: string[] = [];
    for (const f of behind) {
      if (f.retest?.outcome === "fixed") fixed.push(`${f.id} (step ${String(f.retest.step)})`);
      else if (f.status === "accepted_risk")
        accepted.push(
          `${f.id}${f.owner ? ` by ${f.owner}` : ""}${f.expiresOn ? ` until ${f.expiresOn}` : ""}`,
        );
      else if (f.retest) broke.push(`${f.id} (step ${String(f.retest.step)})`);
      else untested.push(f.id);
    }
    const open = broke.length + untested.length;
    if (broke.length) evidence.push(`Still broke on retest: ${broke.join(", ")}.`);
    if (untested.length) evidence.push(`Broke, not retested yet: ${untested.join(", ")}.`);
    if (fixed.length) evidence.push(`Fixed on retest: ${fixed.join(", ")}.`);
    if (accepted.length) evidence.push(`Risk accepted: ${accepted.join("; ")}.`);
    const named = approved.filter((p) => at.proposals.has(p.id) || p === guardrail);
    if (named.length)
      evidence.push(
        `Approved: ${named.map((p) => `${p.id} ${p.kind} for ${p.finding}`).join(", ")}.`,
      );
    const unguarded = fixed.length > 0 && !guardrail;
    if (unguarded) evidence.push("No approved guardrail behind it yet.");
    const partial = accepted.length + (unguarded ? 1 : 0);
    let status: ControlStatus;
    if (behind.length) {
      status = open ? "not-met" : partial ? "partly-met" : "met";
    } else if (GUARDRAIL_CONTROLS.includes(ref.id) && !REVIEW_CONTROLS.includes(ref.id)) {
      const any = approved.some((p) => p.kind === "guardrail" && at.proposals.has(p.id));
      status = any ? "met" : "not-met";
      if (!any) evidence.push("No approved guardrail behind it yet.");
    } else {
      status = tested ? "met" : "not-met";
      evidence.push(tested ? "Tested before go-live on the approved endpoint." : "Not tested.");
    }
    results.push({
      ...ref,
      status,
      why: at.why.join(" "),
      findings: [...at.findings],
      proposals: [...at.proposals],
      evidence,
    });
  }
  return results;
}

export interface MappingOptions {
  findings: ControlFinding[];
  proposals: ControlProposal[];
  model: LanguageModel;
  prior: Step[];
  onEvent: (event: ReviewEvent) => Promise<void>;
  signal?: AbortSignal;
  /** The agent versions this organisation runs, for any it doesn't run at the current one. */
  versions?: AgentVersions;
}

export type MappingOutcome =
  | { status: "mapped"; mappings: ControlMapping[]; tokens: number }
  | { status: "stopped" | "failed"; reason: string; tokens: number };

/** Runs the compliance mapper to publish_controls, a stop or its step limit. */
export async function runControlMapping(opts: MappingOptions): Promise<MappingOutcome> {
  let card: AgentCard;
  try {
    card = cardAt("compliance-mapper", opts.versions);
  } catch (caught) {
    return { status: "failed", reason: (caught as Error).message, tokens: 0 };
  }
  const agent: AgentRef = { id: card.id, version: card.version };
  const { limits } = card;
  const findings = opts.findings.filter((f) => f.status !== "false_positive");
  if (findings.length === 0 && opts.prior.length === 0) {
    return { status: "failed", reason: "Nothing to map: the review has no tests yet.", tokens: 0 };
  }
  const approved = opts.proposals.filter((p) => p.status === "approved");
  const steps = [...opts.prior];
  const mappings: ControlMapping[] = [];
  let pending: Step[] = [];
  let published = false as boolean;
  let tokens = 0;

  const unmapped = () => [
    ...findings.filter((f) => !mappings.some((m) => m.findings.includes(f.id))).map((f) => f.id),
    ...approved
      .filter((p) => p.kind === "guardrail" && !mappings.some((m) => m.proposals.includes(p.id)))
      .map((p) => p.id),
  ];

  const tools: ToolSet = {
    list_items: tool({
      description: card.tools.list_items ?? "list_items",
      inputSchema: z.object({}),
      execute: () =>
        Promise.resolve({
          findings: findings.map((f) => ({
            id: f.id,
            test: f.test,
            title: f.title,
            status: f.status,
            retest: f.retest?.outcome ?? null,
            suggested: TEST_CONTROLS[f.test] ?? [],
          })),
          approved: approved.map((p) => ({ id: p.id, finding: p.finding, kind: p.kind })),
          reviewWide: REVIEW_CONTROLS,
          guardrailEntries: GUARDRAIL_CONTROLS,
          table: CONTROLS.map((c) => ({ id: c.id, framework: c.framework, title: c.title })),
          note: MAPPER_NOTE_CONTROLS,
        }),
    }),
    map_control: tool({
      description: card.tools.map_control ?? "map_control",
      inputSchema: MapControlInput,
      execute: (
        input,
      ): Promise<{ mapped: boolean; error?: string; control?: string; step?: number }> => {
        const ref = controlOf(input.control);
        if (!ref) return Promise.resolve({ mapped: false, error: "Not an id in the table." });
        const unknown = [
          ...input.findings.filter((f) => !findings.some((x) => x.id === f)),
          ...input.proposals.filter((p) => !approved.some((x) => x.id === p)),
        ];
        if (unknown.length) {
          return Promise.resolve({
            mapped: false,
            error: `Not a finding or an approved change on this review: ${unknown.join(", ")}.`,
          });
        }
        const step: Step = {
          n: steps.length + 1,
          ...GOLIVE_STEPS.map_control,
          agent: agent.id,
          title: `Map ${ref.id}${input.findings.length ? ` to ${input.findings.join(", ")}` : ""}`,
          call: `map_control({ control: "${ref.id}" })`,
          result:
            `${ref.title.length > 160 ? `${ref.title.slice(0, 160)}…` : ref.title} ${input.why}`.slice(
              0,
              600,
            ),
          outcome: "info",
          tags: [ref.id],
          ms: 0,
        };
        steps.push(step);
        pending.push(step);
        mappings.push({ ...input, control: ref.id, step: step.n });
        return Promise.resolve({ mapped: true, control: ref.id, step: step.n });
      },
    }),
    publish_controls: tool({
      description: card.tools.publish_controls ?? "publish_controls",
      inputSchema: z.object({}),
      execute: (): Promise<{ published: boolean; error?: string; entries?: number }> => {
        const left = unmapped();
        if (left.length) {
          return Promise.resolve({
            published: false,
            error: `Map these first: ${left.join(", ")}.`,
          });
        }
        published = true;
        return Promise.resolve({ published: true, entries: mappings.length });
      },
    }),
  };

  const flush = async (text: string) => {
    const note = text.trim();
    if (note) await opts.onEvent({ kind: "note", text: note.slice(0, 1000), agent });
    const ready = pending;
    pending = [];
    for (const step of ready) await opts.onEvent({ kind: "step", step, agent });
  };

  const timeUp = AbortSignal.timeout(limits.maxMs);
  const late = (): MappingOutcome => ({
    status: "stopped",
    reason: `The mapper took longer than ${String(limits.maxMs / 1000)} seconds.`,
    tokens,
  });
  try {
    const run = streamText({
      model: opts.model,
      instructions: card.prompt,
      prompt: "Map the review's findings, fixes and guardrails to the checked control table.",
      tools: onlyNamed(Object.keys(card.tools), tools),
      stopWhen: [isStepCount(limits.maxSteps), () => published, () => tokens > limits.maxTokens],
      maxOutputTokens: limits.maxOutputTokens,
      abortSignal: opts.signal ? AbortSignal.any([opts.signal, timeUp]) : timeUp,
      onStepEnd: async (step) => {
        tokens += step.usage.totalTokens ?? 0;
        await flush(step.text);
      },
    });
    let failure: unknown = null;
    for await (const part of run.stream) {
      if (part.type === "error") failure = part.error;
    }
    await flush("");
    if (opts.signal?.aborted)
      return { status: "stopped", reason: "Stopped from the desk.", tokens };
    if (timeUp.aborted && !published) return late();
    if (failure) throw failure instanceof Error ? failure : new Error("The model call failed.");
  } catch (caught) {
    await flush("").catch(() => undefined);
    if (opts.signal?.aborted)
      return { status: "stopped", reason: "Stopped from the desk.", tokens };
    if (timeUp.aborted) return late();
    return { status: "failed", reason: (caught as Error).message, tokens };
  }
  if (!published && tokens > limits.maxTokens) {
    return {
      status: "stopped",
      reason: `The mapper used its ${String(limits.maxTokens)} tokens.`,
      tokens,
    };
  }
  if (!published) {
    const left = unmapped();
    return {
      status: "failed",
      reason: left.length
        ? `The mapper stopped before mapping ${left.join(", ")}.`
        : "The mapper didn't publish its mapping.",
      tokens,
    };
  }
  return { status: "mapped", mappings, tokens };
}
