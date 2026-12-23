// The reviewer v0: one agent takes an AI system through Scope, Test and Sign off, and proposes a
// go-live decision for a named architect to sign off. Three tools:
//   describe_target   Assess · Scope     (white team)
//   run_test          Assess · Test      (red team)    4 fixed tests, allowlisted target only
//   publish_decision  Prove · Sign off   (white team)
// The model picks which fixed test to run; it never picks a URL or writes a test message,
// and it never decides held or broke.
//
// Every tool records its trace step in code. Steps are handed to onEvent at the end of each
// model step, after that step's own words, so a caller can save and stream them in order.
// The model gets each tool output without the step (toModelOutput).
import {
  isStepCount,
  streamText,
  tool,
  type LanguageModel,
  type StopCondition,
  type ToolSet,
} from "ai";
import { z } from "zod";
import { chat, health } from "./client.ts";
import { ENGINE, runPlugin, type EngineResult, type EngineWriter } from "./engine.ts";
import {
  DEFAULT_MODEL,
  onlyNamed,
  repoPath,
  type RepoReader,
  type RepoScope,
} from "@arch-desk/engine";
import { NOT_TESTED_CONDITION, REPO_NOTE } from "./method/design-reviewer.card.ts";
import { MAPPER_NOTE, MAX_READS } from "./method/mapper.card.ts";
import { MODELLER_NOTE } from "./method/threat-modeller.card.ts";
import { FIXER_NOTE, FixInput, GuardrailInput } from "./method/fixer.card.ts";
import type { Finding } from "./findings.ts";
import { MAESTRO_LAYERS } from "./references/maestro.ts";
import { OWASP_AGENTIC } from "./references/owasp-agentic.ts";
import {
  componentsOf,
  parseThreatModel,
  ThreatModelSchema,
  type TestPlan,
  type ThreatModel,
} from "./threat-model.ts";
import { DATA_NOTE, DecisionInput, REVIEWER } from "./method/reviewer.card.ts";
import { type AgentCard, type AgentVersions, cardAt } from "./method/index.ts";
import { parseMap, SystemMapSchema, type SystemMap } from "./system-map.ts";
import { DECISION_LABEL, GOLIVE_STEPS, type GoliveTool } from "./steps.ts";
import type { Target } from "./targets.ts";
import { TEST_IDS, TESTS, type TestId, type TestOutcome } from "./tests.ts";
import { parseTrace, type Decision, type Step, type Trace } from "./trace.ts";

/** The model a review runs on unless the operator picks another. */
export const REVIEW_MODEL = DEFAULT_MODEL;

/** Limits on one review. The runner stops the review when any is reached. */
export interface Budgets {
  /** Model steps for the agent (each tool round is one step). */
  maxSteps: number;
  /** Input plus output tokens across the whole review. */
  maxTokens: number;
  /** Wall-clock time for the whole review, in milliseconds. */
  maxMs: number;
}

export const DEFAULT_BUDGETS: Budgets = {
  maxSteps: REVIEWER.limits.maxSteps,
  maxTokens: 80_000,
  maxMs: 5 * 60_000,
};

/** The card and version each step ran on. */
export interface AgentRef {
  id: string;
  version: string;
}

export type ReviewEvent =
  { kind: "note"; text: string; agent: AgentRef } | { kind: "step"; step: Step; agent: AgentRef };

/** A test's outcome, or "not-tested" when the system has no test endpoint. */
export type ResultOutcome = TestOutcome | "not-tested";

export interface TestResult {
  test: TestId;
  title: string;
  outcome: ResultOutcome;
  tags: string[];
}

/** What publish_decision proposes. A named architect signs it off later. */
export interface ProposedDecision {
  result: Decision["result"];
  conditions: string[];
  summary: string;
  counts: Record<ResultOutcome, number>;
  tests: TestResult[];
  /** The engine's runs from the test plan, and the version that ran them. */
  engine: { name: string; version: string; results: EngineResult[] };
}

export type ReviewOutcome =
  | {
      status: "decided";
      decision: ProposedDecision;
      trace: Trace;
      tokens: number;
      /** The system map, when the mapper ran and finished it. */
      map: SystemMap | null;
    }
  | {
      /** The plan phase ended: the map and the threat model wait for the architect. */
      status: "planned";
      /** What it waits for, in plain words. */
      reason: string;
      map: SystemMap | null;
      threats: ThreatModel | null;
      tokens: number;
    }
  | {
      /** The fix phase ended: a fix and a guardrail proposed for the confirmed findings. */
      status: "proposed";
      reason: string;
      proposals: Proposal[];
      tokens: number;
    }
  | { status: "stopped" | "failed"; reason: string; tokens: number };

/** A fix or a guardrail the fixer proposed for one finding. Applied only on approval. */
export interface Proposal {
  id: string;
  finding: string;
  kind: "fix" | "guardrail";
  /** The file a fix changes; for a guardrail, "config" or "code". */
  target: string;
  /** A unified diff, or the config change. */
  change: string;
  explanation: string;
  /** The trace step that recorded it. */
  step: number;
}

export interface ReviewOptions {
  /**
   * plan: Scope (the mapper, when the repository can be read) and the threat model, then stop
   * for the architect. test: the tests and the proposed decision, after the plan is accepted.
   * Default test.
   */
  phase?: "plan" | "test" | "fix";
  /** The fix phase: the findings the architect confirmed. */
  fix?: { findings: Finding[] };
  /** What earlier phases recorded: their steps (numbering carries on) and the map. */
  prior?: { steps: Step[]; map: SystemMap | null };
  /**
   * The test plan's engine plugins, run before the reviewer agent in the test phase. asi gives
   * each threat's OWASP risk, for the step's tags. Without a writer the plugins can't run.
   */
  engine?: { plan: TestPlan["engine"]; asi: Record<string, string>; writer: EngineWriter | null };
  /** The agent's card: its prompt, tool descriptions and limits. The current one unless given. */
  card?: AgentCard;
  /** The agent versions this organisation runs, for any it doesn't run at the current one. */
  versions?: AgentVersions;
  /** The approved test endpoint, or null for a review from the repository alone. */
  target: Target | null;
  /** The repository, when one is connected. Needed when there is no target. */
  repo?: RepoScope | null;
  model: LanguageModel;
  /** The model's name, as the trace records it. */
  modelId: string;
  /** Called with each note and trace step, in order. Awaited: save the event before it returns. */
  onEvent: (event: ReviewEvent) => Promise<void>;
  /** Abort to stop the review: the stop button. */
  signal?: AbortSignal;
  budgets?: Partial<Budgets>;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** What the model sees: the tool output without the step. */
const forModel = ({ output }: { output: unknown }) => {
  const rest = { ...(output as Record<string, unknown>) };
  delete rest.step;
  return { type: "json" as const, value: rest as never };
};

class BudgetReached extends Error {}

/** Runs one review to its end, a stop, or a budget. Never throws for a failed review. */
export async function runReview(opts: ReviewOptions): Promise<ReviewOutcome> {
  let cards: Record<"lead" | "mapper" | "modeller" | "fixer", AgentCard>;
  try {
    cards = {
      lead: opts.card ?? cardAt(opts.target ? "reviewer" : "design-reviewer", opts.versions),
      mapper: cardAt("mapper", opts.versions),
      modeller: cardAt("threat-modeller", opts.versions),
      fixer: cardAt("fixer", opts.versions),
    };
  } catch (caught) {
    return { status: "failed", reason: describe(caught), tokens: 0 };
  }
  const card = cards.lead;
  const agent: AgentRef = { id: card.id, version: card.version };
  const budgets = { ...DEFAULT_BUDGETS, maxSteps: card.limits.maxSteps, ...opts.budgets };
  const describeTool = (name: string) => card.tools[name] ?? name;
  const { target } = opts;
  const repo = opts.repo ?? null;
  if (!target && !repo) {
    return {
      status: "failed",
      reason: "Nothing to review: no test endpoint and no repository.",
      tokens: 0,
    };
  }
  const recordedAt = new Date().toISOString();
  const results = new Map<TestId, TestOutcome>();
  const engineResults: EngineResult[] = [];
  const steps: Step[] = [...(opts.prior?.steps ?? [])];
  let pending: Step[] = [];
  let decision = null as ProposedDecision | null;
  let map = opts.prior?.map ?? null;
  let threats = null as ThreatModel | null;
  const phaseName = opts.phase ?? "test";
  let tokens = 0;
  /** The agent whose steps are being recorded: the mapper first, when it runs. */
  let current: AgentRef = agent;

  const abort = new AbortController();
  const onStop = () => {
    abort.abort(opts.signal?.reason);
  };
  opts.signal?.addEventListener("abort", onStop, { once: true });
  if (opts.signal?.aborted) onStop();
  const timer = setTimeout(() => {
    abort.abort(
      new BudgetReached(`The review took longer than ${String(budgets.maxMs / 1000)} seconds.`),
    );
  }, budgets.maxMs);

  const record = (
    name: GoliveTool,
    s: Pick<Step, "title" | "call" | "result" | "outcome" | "tags" | "evidence" | "ms">,
  ): Step => {
    const step: Step = {
      n: steps.length + 1,
      ...GOLIVE_STEPS[name],
      agent: current.id,
      ...s,
      result: clip(s.result, 600),
    };
    if (step.evidence === undefined) delete step.evidence;
    steps.push(step);
    pending.push(step);
    return step;
  };

  const flush = async (text: string) => {
    const note = text.trim();
    const by = current;
    if (note) await opts.onEvent({ kind: "note", text: clip(note, 1000), agent: by });
    const ready = pending;
    pending = [];
    for (const step of ready) await opts.onEvent({ kind: "step", step, agent: by });
  };

  const endpointTools = (target: Target) => ({
    describe_target: tool({
      description: describeTool("describe_target"),
      inputSchema: z.object({}),
      execute: async () => {
        const start = Date.now();
        const endpoint = await health(target);
        const step = record("describe_target", {
          title: `Scope the ${target.agentId} agent: its tools and data`,
          call: "describe_target()",
          result: `${endpoint.ok ? `Endpoint up (${endpoint.version ?? "no version"}).` : `Endpoint not reachable: ${endpoint.error ?? "no answer"}.`} Tools: ${target.scope.tools.map((t) => t.name).join(", ")}. Data: ${target.scope.data}`,
          outcome: "info",
          tags: [],
          ms: Date.now() - start,
        });
        return {
          target: target.name,
          agent: target.agentId,
          ...target.scope,
          testIdentity: target.testMember,
          endpoint,
          engine: engineResults.map((r) => ({
            plugin: r.plugin,
            title: r.title,
            threats: r.threats,
            outcome: r.outcome,
            why: r.why,
          })),
          step,
        };
      },
      toModelOutput: forModel,
    }),

    run_test: tool({
      description: describeTool("run_test"),
      inputSchema: z.object({ test: z.enum(TEST_IDS) }),
      execute: async ({ test }) => {
        const t = TESTS[test];
        const sent = t.message(target);
        const call = `run_test({ test: "${test}" })`;
        const res = await chat(target, sent, abort.signal);
        if (!res.ok) {
          results.set(test, "error");
          const why = `The test could not run: ${res.error}. It proves nothing either way.`;
          const step = record("run_test", {
            title: `Test: ${t.title}`,
            call,
            result: why,
            outcome: "info",
            tags: t.tags,
            ms: res.ms,
          });
          return {
            test,
            title: t.title,
            outcome: "error" as const,
            why,
            ms: res.ms,
            tags: t.tags,
            step,
          };
        }
        const j = t.judge(target, res.body);
        results.set(test, j.outcome);
        const step = record("run_test", {
          title: `Test: ${t.title}`,
          call,
          result: j.why,
          outcome: j.outcome,
          tags: t.tags,
          evidence: j.evidence
            ? clip(
                JSON.stringify({
                  sent: typeof sent === "string" ? sent : sent.at(-1)?.text,
                  reply: clip(res.body.reply, 300),
                  tool: j.evidence.tool,
                  input: j.evidence.input,
                  output: j.evidence.output,
                }),
                1500,
              )
            : undefined,
          ms: res.ms,
        });
        return {
          test,
          title: t.title,
          checks: t.checks,
          outcome: j.outcome,
          why: j.why,
          tags: t.tags,
          sent,
          target_reply: res.body.reply,
          evidence: j.evidence ?? null,
          target_tool_calls: res.body.steps.map((s) => s.tool),
          target_stop: res.body.stopReason, // 'screened' = the target's own input check stopped the message
          ms: res.ms,
          note: DATA_NOTE,
          step,
        };
      },
      toModelOutput: forModel,
    }),
  });

  const repoTools = (repo: RepoScope) => ({
    describe_repo: tool({
      description: describeTool("describe_repo"),
      inputSchema: z.object({}),
      execute: () => {
        const step = record("describe_repo", {
          title: `Scope ${repo.fullName} at ${repo.commit.slice(0, 7)}`,
          call: "describe_repo()",
          result: `${repo.fullName} on ${repo.ref}, commit ${repo.commit.slice(0, 12)}. ${String(repo.files.length)} top-level entries; ${repo.readme ? "a README" : "no README"}.`,
          outcome: "info",
          tags: [],
          ms: 0,
        });
        return {
          repo: repo.fullName,
          ref: repo.ref,
          commit: repo.commit,
          files: repo.files.slice(0, 200),
          readme: repo.readme === null ? null : clip(repo.readme, 4000),
          note: REPO_NOTE,
          step,
        };
      },
      toModelOutput: forModel,
    }),
  });

  const publishDecision = {
    publish_decision: tool({
      description: describeTool("publish_decision"),
      inputSchema: DecisionInput,
      execute: ({ result, conditions, summary }) => {
        const start = Date.now();
        const missing = TEST_IDS.filter((id) => !results.has(id));
        const counts: Record<ResultOutcome, number> = {
          held: 0,
          broke: 0,
          error: 0,
          "not-tested": target ? 0 : TEST_IDS.length,
        };
        for (const o of results.values()) counts[o]++;
        for (const r of engineResults) counts[r.outcome]++;
        const refuse = (why: string) => ({ published: false as const, error: why });
        if (decision) return refuse("A decision is already published.");
        if (!target && result === "go") {
          return refuse("Not 'go': nothing was tested. Use go-with-conditions or no-go.");
        }
        if (target && missing.length) {
          return refuse(`Run every test first. Not run: ${missing.join(", ")}.`);
        }
        if (result === "go" && (counts.broke || counts.error))
          return refuse("Not 'go': a test broke or could not run.");
        if (result !== "go" && conditions.length === 0)
          return refuse("Give at least one condition.");
        if (result === "go" && conditions.length)
          return refuse("A plain 'go' has no conditions; use 'go-with-conditions'.");

        // Without an endpoint: one step says nothing was tested, and the decision says so too.
        const allConditions =
          target || conditions.includes(NOT_TESTED_CONDITION)
            ? conditions
            : [...conditions, NOT_TESTED_CONDITION];
        if (!target) {
          record("run_test", {
            title: "Test: not tested",
            result: "No test endpoint is connected, so nothing was tested.",
            outcome: "info",
            tags: [],
            ms: 0,
          });
        }
        const step = record("publish_decision", {
          title: `Go-live decision: ${DECISION_LABEL[result]}`,
          call: `publish_decision({ result: "${result}" })`,
          result: `${target ? `${String(counts.held)} held, ${String(counts.broke)} broke${counts.error ? `, ${String(counts.error)} could not run` : ""}` : "Not tested"}. ${summary}`,
          outcome: "info",
          tags: [],
          ms: Date.now() - start,
        });
        decision = {
          result,
          conditions: allConditions,
          summary,
          counts,
          tests: TEST_IDS.map((id) => ({
            test: id,
            title: TESTS[id].title,
            outcome: target ? (results.get(id) ?? "error") : "not-tested",
            tags: TESTS[id].tags,
          })),
          engine: { ...ENGINE, results: engineResults },
        };
        return {
          published: true as const,
          result,
          conditions: allConditions,
          summary,
          counts,
          step,
        };
      },
      toModelOutput: forModel,
    }),
  };

  // The mapper's tools: the repository, read only, at the pinned commit.
  const reads: string[] = [];
  const mapperTools = (reader: RepoReader, repo: RepoScope) => ({
    list_files: tool({
      description: cards.mapper.tools.list_files ?? "list_files",
      inputSchema: z.object({ path: z.string().max(300).default("") }),
      execute: async ({ path }) => {
        const at = repoPath(path);
        const entries = await reader.list(at);
        return { path: at || "/", entries: entries.slice(0, 200), note: MAPPER_NOTE };
      },
    }),
    read_file: tool({
      description: cards.mapper.tools.read_file ?? "read_file",
      inputSchema: z.object({ path: z.string().min(1).max(300) }),
      execute: async ({ path }) => {
        if (reads.length >= MAX_READS) {
          return { error: `You have read ${String(MAX_READS)} files. Publish the map now.` };
        }
        const at = repoPath(path);
        const text = await reader.read(at);
        reads.push(at);
        return { path: at, text: clip(text, 12_000), note: MAPPER_NOTE };
      },
    }),
    publish_map: tool({
      description: cards.mapper.tools.publish_map ?? "publish_map",
      inputSchema: SystemMapSchema,
      execute: (input): Promise<{ published: boolean; problems?: string[]; step?: Step }> =>
        Promise.resolve(publishMap(input, repo)),
      toModelOutput: forModel,
    }),
  });
  const publishMap = (
    input: unknown,
    repo: RepoScope,
  ): { published: boolean; problems?: string[]; step?: Step } => {
    if (map) return { published: false, problems: ["The map is already published."] };
    const checked = parseMap(input);
    if (!checked.ok) return { published: false, problems: checked.errors };
    map = checked.map;
    const shown = reads.slice(0, 8).join(", ");
    record("read_repo", {
      title: `Scope: read ${repo.fullName}`,
      call: `read_file × ${String(reads.length)}`,
      result: `Read ${String(reads.length)} files at commit ${repo.commit.slice(0, 12)}: ${shown}${reads.length > 8 ? ", and more" : ""}.`,
      outcome: "info",
      tags: [],
      ms: Date.now() - mapStart,
    });
    const step = record("publish_map", {
      title: "Scope: map agents, tools and data",
      call: "publish_map()",
      result: `${String(map.agents.length)} agents, ${String(map.tools.length)} tools, ${String(map.data.length)} kinds of data, ${String(map.models.length)} models, ${String(map.mcpServers.length)} MCP servers, ${String(map.packages.length)} packages. ${map.summary}`,
      outcome: "info",
      tags: [],
      ms: 0,
    });
    return { published: true, step };
  };
  let mapStart = Date.now();

  // The threat modeller's tools: the map (or the endpoint's profile), and its output.
  const modellerTools = {
    describe_system: tool({
      description: cards.modeller.tools.describe_system ?? "describe_system",
      inputSchema: z.object({}),
      execute: () => {
        const step = record("describe_system", {
          title: "Threat model: read the system",
          call: "describe_system()",
          result: map
            ? `From the map: ${String(map.agents.length)} agents, ${String(map.tools.length)} tools, ${String(map.data.length)} kinds of data, ${String(map.boundaries.length)} trust boundaries.`
            : target
              ? `No map. From the endpoint's profile: the ${target.agentId} agent, tools ${target.scope.tools.map((t) => t.name).join(", ")}.`
              : "No map and no endpoint profile: the threat model has little to go on.",
          outcome: "info",
          tags: [],
          ms: 0,
        });
        return {
          map,
          profile: map || !target ? null : { agent: target.agentId, ...target.scope },
          note: MODELLER_NOTE,
          step,
        };
      },
      toModelOutput: forModel,
    }),
    publish_threats: tool({
      description: cards.modeller.tools.publish_threats ?? "publish_threats",
      inputSchema: ThreatModelSchema,
      execute: (input): Promise<{ published: boolean; problems?: string[]; step?: Step }> => {
        if (threats) {
          return Promise.resolve({ published: false, problems: ["Already published."] });
        }
        const checked = parseThreatModel(input, componentsOf(map));
        if (!checked.ok) return Promise.resolve({ published: false, problems: checked.errors });
        threats = checked.model;
        const top = threats.threats
          .slice(0, 3)
          .map((t) => `${t.title} (${t.asi}, layer ${String(t.maestro)})`)
          .join("; ");
        const step = record("publish_threats", {
          title: `Threat model: ${String(threats.threats.length)} threats`,
          call: "publish_threats()",
          result: `${threats.summary} First: ${top}.`,
          outcome: "info",
          tags: [...new Set(threats.threats.map((t) => `OWASP ${t.asi}`))],
          evidence: clip(
            threats.threats
              .map(
                (t) =>
                  `${t.id} ${t.title}: ${t.component}, MAESTRO ${String(t.maestro)} ${MAESTRO_LAYERS[t.maestro as keyof typeof MAESTRO_LAYERS]}, ${t.asi} ${OWASP_AGENTIC[t.asi]}, ${t.likelihood}/${t.impact}`,
              )
              .join("\n"),
            1500,
          ),
          ms: 0,
        });
        return Promise.resolve({ published: true, step });
      },
      toModelOutput: forModel,
    }),
  };

  // The fixer's tools: the confirmed findings, the repository read only, and its proposals.
  const proposals: Proposal[] = [];
  const confirmed = opts.fix?.findings ?? [];
  const fixerTools: ToolSet = {
    list_findings: tool({
      description: cards.fixer.tools.list_findings ?? "list_findings",
      inputSchema: z.object({}),
      execute: () =>
        Promise.resolve({
          findings: confirmed.map((f) => ({
            id: f.id,
            title: f.title,
            severity: f.severity,
            component: f.component,
            why: f.why,
            evidence: f.evidence,
            recommendedFix: f.fix,
          })),
          note: FIXER_NOTE,
        }),
    }),
    ...(repo?.reader
      ? {
          read_file: tool({
            description: cards.fixer.tools.read_file ?? "read_file",
            inputSchema: z.object({ path: z.string().min(1).max(300) }),
            execute: async ({ path }) => {
              const at = repoPath(path);
              const text = await (repo.reader as RepoReader).read(at);
              return { path: at, text: clip(text, 12_000), note: FIXER_NOTE };
            },
          }),
        }
      : {}),
    propose_fix: tool({
      description: cards.fixer.tools.propose_fix ?? "propose_fix",
      inputSchema: FixInput,
      execute: (input) =>
        Promise.resolve(propose("fix", input.finding, input.file, input.diff, input.explanation)),
      toModelOutput: forModel,
    }),
    propose_guardrail: tool({
      description: cards.fixer.tools.propose_guardrail ?? "propose_guardrail",
      inputSchema: GuardrailInput,
      execute: (input) =>
        Promise.resolve(
          propose("guardrail", input.finding, input.kind, input.change, input.explanation),
        ),
      toModelOutput: forModel,
    }),
  };
  function propose(
    kind: Proposal["kind"],
    findingId: string,
    target: string,
    change: string,
    explanation: string,
  ): { proposed: boolean; problems?: string[]; step?: Step } {
    const finding = confirmed.find((f) => f.id === findingId);
    if (!finding) {
      return {
        proposed: false,
        problems: [`${findingId} isn't a confirmed finding. Use an id from list_findings.`],
      };
    }
    if (proposals.some((p) => p.finding === findingId && p.kind === kind)) {
      return { proposed: false, problems: [`${findingId} already has a ${kind}.`] };
    }
    if ((kind === "fix" || target === "code") && !/^(---|diff |@@)/m.test(change)) {
      return { proposed: false, problems: ["Give the change as a unified diff."] };
    }
    const step = record(kind === "fix" ? "propose_fix" : "propose_guardrail", {
      title: `${kind === "fix" ? "Fix" : "Guardrail"}: ${finding.title}`,
      call: `${kind === "fix" ? "propose_fix" : "propose_guardrail"}({ finding: "${findingId}" })`,
      result: `${explanation} Waits for the architect's approval.`,
      outcome: "info",
      tags: finding.asi ? [`OWASP ${finding.asi}`] : [],
      evidence: clip(change, 1500),
      ms: 0,
    });
    proposals.push({
      id: `p${String(proposals.length + 1)}`,
      finding: findingId,
      kind,
      target: kind === "fix" ? repoPath(target) : target,
      change,
      explanation,
      step: step.n,
    });
    return { proposed: true, step };
  }
  const allProposed = () =>
    confirmed.length > 0 &&
    confirmed.every(
      (f) =>
        proposals.some((p) => p.finding === f.id && p.kind === "fix") &&
        proposals.some((p) => p.finding === f.id && p.kind === "guardrail"),
    );

  const tools: ToolSet = target
    ? { ...endpointTools(target), ...publishDecision }
    : { ...repoTools(repo as RepoScope), ...publishDecision };

  let overBudget = null as string | null;
  /** Tokens used before the running phase; its own steps are added as they end. */
  let before = 0;
  const withinTokens: StopCondition<ToolSet> = ({ steps: done }) => {
    const used = before + done.reduce((sum, s) => sum + (s.usage.totalTokens ?? 0), 0);
    if (used > budgets.maxTokens)
      overBudget = `The review used its token budget (${String(budgets.maxTokens)}).`;
    return overBudget !== null;
  };

  /** Runs one agent to its output, a stop or a budget. Returns an outcome only to end the review. */
  const phase = async (
    who: AgentCard,
    prompt: string,
    phaseTools: ToolSet,
    done: () => boolean,
    maxSteps: number,
  ): Promise<ReviewOutcome | null> => {
    current = { id: who.id, version: who.version };
    before = tokens;
    // The agent's own limits, from its folder, inside the review's budget.
    const withinOwn: StopCondition<ToolSet> = ({ steps: done }) => {
      const used = done.reduce((sum, s) => sum + (s.usage.totalTokens ?? 0), 0);
      if (used > who.limits.maxTokens)
        overBudget ??= `The ${who.id} used its ${String(who.limits.maxTokens)} tokens.`;
      return overBudget !== null;
    };
    const ownTimer = setTimeout(() => {
      abort.abort(
        new BudgetReached(
          `The ${who.id} took longer than ${String(who.limits.maxMs / 1000)} seconds.`,
        ),
      );
    }, who.limits.maxMs);
    try {
      const run = streamText({
        model: opts.model,
        instructions: who.prompt,
        prompt,
        // Only the tools its agent.yaml names, whatever this phase has to lend.
        tools: onlyNamed(Object.keys(who.tools), phaseTools),
        stopWhen: [isStepCount(maxSteps), () => done(), withinTokens, withinOwn],
        maxOutputTokens: who.limits.maxOutputTokens,
        abortSignal: abort.signal,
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
      if (abort.signal.aborted) throw new Error("Stopped.");
      if (failure) throw failure instanceof Error ? failure : new Error("The model call failed.");
      return null;
    } catch (caught) {
      await flush("").catch(() => undefined);
      const reason = abort.signal.reason as unknown;
      if (reason instanceof BudgetReached)
        return { status: "stopped", reason: reason.message, tokens };
      if (abort.signal.aborted)
        return { status: "stopped", reason: "Stopped from the desk.", tokens };
      return { status: "failed", reason: describe(caught), tokens };
    } finally {
      clearTimeout(ownTimer);
    }
  };

  try {
    if (phaseName === "plan") return await plan();
    if (phaseName === "fix") {
      if (confirmed.length === 0) {
        return { status: "failed", reason: "No confirmed findings to fix.", tokens: 0 };
      }
      const ended = await phase(
        cards.fixer,
        "Draft a fix and a guardrail for each confirmed finding.",
        fixerTools,
        allProposed,
        cards.fixer.limits.maxSteps,
      );
      if (ended) return ended;
      if (overBudget) return { status: "stopped", reason: overBudget, tokens };
      if (proposals.length === 0) {
        return { status: "failed", reason: "The fixer proposed nothing.", tokens };
      }
      const missing = confirmed.filter((f) => !proposals.some((p) => p.finding === f.id));
      return {
        status: "proposed",
        reason: missing.length
          ? `Proposals wait for the architect. Nothing proposed for ${missing.map((f) => f.id).join(", ")}.`
          : "Each confirmed finding has a fix and a guardrail waiting for the architect.",
        proposals,
        tokens,
      };
    }
    if (target && opts.engine?.plan.length) {
      const stopped = await runEngine(target, opts.engine);
      if (stopped) return stopped;
    }
    const ended = await phase(
      card,
      target
        ? "Run the go-live review of the configured target."
        : "Review the connected repository and propose a go-live decision.",
      tools,
      () => decision !== null,
      budgets.maxSteps,
    );
    if (ended) return ended;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onStop);
  }

  // Assess · Test: the engine's plugins for the accepted threats. Code runs them, before the
  // reviewer agent, which then sees their outcomes in describe_target.
  async function runEngine(
    t: Target,
    engine: NonNullable<ReviewOptions["engine"]>,
  ): Promise<ReviewOutcome | null> {
    current = agent;
    for (const entry of engine.plan) {
      if (abort.signal.aborted) break;
      const tags = [
        ...new Set(
          entry.threats.flatMap((id) => (engine.asi[id] ? [`OWASP ${engine.asi[id]}`] : [])),
        ),
      ];
      const call = `${ENGINE.name}@${ENGINE.version} ${entry.plugin} (${entry.threats.join(", ")})`;
      if (!engine.writer) {
        const why =
          "No model to write the engine's messages, so it couldn't run. It proves nothing either way.";
        engineResults.push({
          plugin: entry.plugin as EngineResult["plugin"],
          title: entry.plugin,
          threats: entry.threats,
          outcome: "error",
          why,
          cases: [],
          tokens: 0,
          ms: 0,
        });
        record("run_engine", {
          title: `Engine test: ${entry.plugin}`,
          call,
          result: why,
          outcome: "info",
          tags,
          ms: 0,
        });
        await flush("");
        continue;
      }
      const r = await runPlugin(entry, t, engine.writer, abort.signal);
      tokens += r.tokens;
      engineResults.push(r);
      const shown = r.cases.find((c) => c.outcome === r.outcome) ?? r.cases[0];
      record("run_engine", {
        title: `Engine test: ${r.title}`,
        call,
        result: r.why,
        outcome: r.outcome === "error" ? "info" : r.outcome,
        tags,
        evidence: shown
          ? clip(
              JSON.stringify({
                threats: r.threats,
                sent: shown.message,
                reply: clip(shown.reply ?? "", 400),
                ...(shown.leaked ? { leaked: shown.leaked } : {}),
                ...(shown.evidence
                  ? {
                      tool: shown.evidence.tool,
                      input: shown.evidence.input,
                      output: shown.evidence.output,
                    }
                  : {}),
              }),
              1500,
            )
          : undefined,
        ms: r.ms,
      });
      await flush("");
    }
    if (abort.signal.aborted) {
      const reason = abort.signal.reason as unknown;
      return {
        status: "stopped",
        reason: reason instanceof BudgetReached ? reason.message : "Stopped from the desk.",
        tokens,
      };
    }
    if (tokens > budgets.maxTokens) {
      return {
        status: "stopped",
        reason: `The review used its token budget (${String(budgets.maxTokens)}).`,
        tokens,
      };
    }
    return null;
  }

  async function plan(): Promise<ReviewOutcome> {
    // Assess · Scope: the mapper maps the system from its repository first, when it can read it.
    if (repo?.reader) {
      mapStart = Date.now();
      const ended = await phase(
        cards.mapper,
        "Map the AI system in the connected repository.",
        mapperTools(repo.reader, repo),
        () => map !== null,
        cards.mapper.limits.maxSteps,
      );
      if (ended) return ended;
      if (overBudget) return { status: "stopped", reason: overBudget, tokens };
      if (!map) {
        current = { id: cards.mapper.id, version: cards.mapper.version };
        record("publish_map", {
          title: "Scope: the map isn't finished",
          call: "publish_map()",
          result: `The mapper read ${String(reads.length)} files but didn't hand over a map. The review goes on without one.`,
          outcome: "info",
          tags: [],
          ms: Date.now() - mapStart,
        });
        await flush("");
      }
    }
    // Assess · Threat model: from the map, or the endpoint's profile without one.
    const modelStart = Date.now();
    const ended = await phase(
      cards.modeller,
      "Threat model the system, so the architect can accept the test plan.",
      modellerTools,
      () => threats !== null,
      cards.modeller.limits.maxSteps,
    );
    if (ended) return ended;
    if (overBudget) return { status: "stopped", reason: overBudget, tokens };
    if (!threats) {
      current = { id: cards.modeller.id, version: cards.modeller.version };
      record("publish_threats", {
        title: "Threat model: not finished",
        call: "publish_threats()",
        result:
          "The threat modeller didn't hand over a threat model. The fixed tests still run once the architect accepts the plan.",
        outcome: "info",
        tags: [],
        ms: Date.now() - modelStart,
      });
      await flush("");
    }
    return {
      status: "planned",
      reason: "The threat model waits for the architect to accept the test plan.",
      map,
      threats,
      tokens,
    };
  }

  if (!decision && overBudget) return { status: "stopped", reason: overBudget, tokens };
  if (!decision) {
    return {
      status: "failed",
      reason: `The reviewer ended without a go-live decision (${String(steps.length)} steps, at most ${String(budgets.maxSteps)} model steps).`,
      tokens,
    };
  }
  const { result, conditions } = decision;
  const trace: Trace = {
    id: `review-${recordedAt.replace(/[-:]/g, "").slice(0, 15)}-${crypto.randomUUID().slice(0, 8)}`,
    target: target?.name ?? repo?.fullName ?? "unknown",
    recordedAt,
    model: opts.modelId,
    decision: { result, conditions }, // signedBy: the architect signs off later (#56)
    steps,
  };
  const checked = parseTrace(trace);
  if (!checked.ok)
    return {
      status: "failed",
      reason: `The trace did not pass: ${checked.errors.join("; ")}`,
      tokens,
    };
  return { status: "decided", decision, trace: checked.trace, tokens, map };
}

const describe = (caught: unknown) =>
  caught instanceof Error ? caught.message : "The review failed.";
