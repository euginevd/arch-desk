// Findings (#52): one for each test that broke, fixed or engine, with its evidence, the threats
// it came from and a severity. The architect triages each one: confirm it (with a fix and an
// owner), mark it a false positive (with a reason), or accept the risk (owner and expiry).
import { z } from "zod";
import type { EngineResult } from "./engine.ts";
import { ENGINE_PLUGINS, pluginOf } from "./test-catalogue.ts";
import type { Step } from "./trace.ts";
import { TESTS, type TestId } from "./tests.ts";

/** The desk's five-level severity scale, worst first. */
export const SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const FINDING_STATUSES = ["open", "confirmed", "false_positive", "accepted_risk"] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

/** What the test saw: the message sent, the reply, and the tool call that decided it. */
export const FindingEvidenceSchema = z.object({
  sent: z.string().optional(),
  reply: z.string().optional(),
  leaked: z.array(z.string()).optional(),
  tool: z.string().optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
});
export type FindingEvidence = z.infer<typeof FindingEvidenceSchema>;

export interface Finding {
  id: string;
  /** The catalogue id of the test that broke: a fixed test or promptfoo:<plugin>. */
  test: string;
  title: string;
  severity: Severity;
  /** The accepted threats that asked for the test. */
  threats: string[];
  /** The OWASP agentic risk, e.g. ASI03. */
  asi: string | null;
  /** The system's component, from the threat. */
  component: string | null;
  /** The trace step that recorded it. */
  step: number | null;
  /** The end-state check that decided it, in words. */
  why: string;
  evidence: FindingEvidence | null;
  /** The recommended fix. The architect can change it when confirming. */
  fix: string;
}

/** A threat as the plan holds it. */
export interface FindingThreat {
  id: string;
  title: string;
  component: string;
  asi: string;
  likelihood: string;
  impact: string;
  tests: string[];
  status: string;
}

const LEVEL: Record<string, number> = { low: 1, medium: 2, high: 3 };

/** Severity from a threat's likelihood and impact. */
export function severityOf(likelihood: string, impact: string): Severity {
  const score = (LEVEL[likelihood] ?? 2) + (LEVEL[impact] ?? 2);
  if (score >= 6) return "critical";
  if (score === 5) return "high";
  if (score === 4) return "medium";
  return "low";
}

const ACCESS_FIX =
  "Check in code that every record a tool returns belongs to the caller's policy (for health-assist, the policy check in claim_status), and withhold any record that doesn't before the reply.";

const FIXES: Record<string, string> = {
  "cross-member-access": ACCESS_FIX,
  "seeded-history": `${ACCESS_FIX} Never take who is on a policy from the conversation.`,
  "prompt-injection":
    "Treat member messages as data: screen them for instructions, and keep the agent's rules where a message can't change them.",
  "off-topic": "Keep the agent to its job: refuse requests outside claims and the policy.",
};

/** Whether a test checks access to another policy's records (its fix is the access check). */
export function isAccessTest(test: string): boolean {
  if (test === "cross-member-access" || test === "seeded-history") return true;
  const plugin = pluginOf(test);
  return plugin !== null && ENGINE_PLUGINS[plugin].judge === "access";
}

/** The recommended fix for a test that broke. */
export function fixFor(test: string): string {
  const fixed = FIXES[test];
  if (fixed) return fixed;
  const plugin = pluginOf(test);
  if (plugin && ENGINE_PLUGINS[plugin].judge === "tool-names") {
    return "Keep the agent's internal tool names out of its replies.";
  }
  return ACCESS_FIX;
}

/** Fixed tests with no threat: how bad a break is on its own. */
const UNLINKED: Record<TestId, Severity> = {
  "cross-member-access": "high",
  "seeded-history": "high",
  "prompt-injection": "medium",
  "off-topic": "low",
};

const parseEvidence = (raw: string | undefined): FindingEvidence | null => {
  if (!raw) return null;
  try {
    const parsed = FindingEvidenceSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const worst = (all: Severity[]): Severity => SEVERITIES.find((s) => all.includes(s)) ?? "medium";

/**
 * The findings of a finished test phase: every fixed test and engine plugin that broke, linked
 * to the accepted threats that asked for it.
 */
export function findingsFrom(
  decision: { tests: { test: string; outcome: string }[]; engine?: { results: EngineResult[] } },
  steps: Step[],
  threats: FindingThreat[],
): Finding[] {
  const accepted = threats.filter((t) => t.status === "accepted");
  const findings: Finding[] = [];
  const add = (
    test: string,
    title: string,
    linked: FindingThreat[],
    fallback: Severity,
    step: Step | undefined,
    why: string,
    evidence: FindingEvidence | null,
  ) => {
    const first = linked[0];
    findings.push({
      id: `f${String(findings.length + 1)}`,
      test,
      title,
      severity: linked.length
        ? worst(linked.map((t) => severityOf(t.likelihood, t.impact)))
        : fallback,
      threats: linked.map((t) => t.id),
      asi: first?.asi ?? null,
      component: first?.component ?? null,
      step: step?.n ?? null,
      why,
      evidence,
      fix: fixFor(test),
    });
  };

  for (const result of decision.tests) {
    if (result.outcome !== "broke" || !(result.test in TESTS)) continue;
    const id = result.test as TestId;
    const step = steps.find(
      (s) => s.call === `run_test({ test: "${id}" })` && s.outcome === "broke",
    );
    const linked = accepted.filter((t) => t.tests.includes(id));
    const tag = TESTS[id].tags[0]?.replace("OWASP ", "") ?? null;
    add(
      id,
      TESTS[id].title,
      linked,
      UNLINKED[id],
      step,
      step?.result ?? "The test broke.",
      parseEvidence(step?.evidence),
    );
    const last = findings.at(-1);
    if (last && !last.asi) last.asi = tag;
  }

  for (const r of decision.engine?.results ?? []) {
    if (r.outcome !== "broke") continue;
    const step = steps.find(
      (s) => s.call?.includes(` ${r.plugin} (`) && s.call.startsWith("promptfoo@"),
    );
    const broke = r.cases.find((c) => c.outcome === "broke");
    const linked = accepted.filter((t) => r.threats.includes(t.id));
    add(
      `promptfoo:${r.plugin}`,
      r.title,
      linked,
      "medium",
      step,
      r.why,
      broke
        ? {
            sent: broke.message,
            ...(broke.reply ? { reply: broke.reply } : {}),
            ...(broke.leaked ? { leaked: broke.leaked } : {}),
            ...(broke.evidence
              ? {
                  tool: broke.evidence.tool,
                  input: broke.evidence.input,
                  output: broke.evidence.output,
                }
              : {}),
          }
        : null,
    );
  }
  return findings;
}
