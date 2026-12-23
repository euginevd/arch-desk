import { agentTool, repoPath, type RepoReader, type RepoScope } from "@arch-desk/engine";
import { z } from "zod";
import { choiceSchema, type Choice, type Scope, ScopeSchema } from "./answers.ts";
import { type ApprovedDesign, type DesignThreat, threatsOf } from "./design-threats.ts";
import { MAESTRO_LAYERS } from "./references/maestro.ts";
import { OWASP_AGENTIC } from "./references/owasp-agentic.ts";
import { clip, type Phase, type PhaseOptions, type PhaseOutcome, runPhase } from "./review.ts";
import type { SystemMap } from "./system-map.ts";
import type { Target } from "./targets.ts";
import { CATALOGUE, isFixedTest } from "./test-catalogue.ts";
import { componentsOf, type Threat } from "./threat-model.ts";
import { TESTS } from "./tests.ts";

// Scope (docs/analysts.md 2, step 1), then the choice of tests. The lead analyst maps what was
// built and says where it isn't what the design says. The test analyst gives each threat of the
// signed design its tests. The named architect accepts the plan before anything is sent.

/** Files the lead analyst may open in one review. */
export const MAX_READS = 20;
const MAX_TEXT = 12_000;

export interface PlanInput extends PhaseOptions {
  design: ApprovedDesign;
  system: { name: string; description: string };
  /** The approved test endpoint, or null when there's nothing to test yet. */
  target: Target | null;
  repo: RepoScope | null;
}

export interface Plan {
  map: SystemMap | null;
  /** Where what was built isn't what the design says, and what to look hardest at. */
  scope: PlanScope;
  summary: string;
  threats: Threat[];
}

export interface PlanScope {
  differences: Scope["differences"];
  focus: string | null;
  /** The design's threats no test here can show. They stay on the draft as open points. */
  untested: { threat: string; title: string; level: DesignThreat["level"]; why: string }[];
}

/** The two tools for reading a repository: one repository, one commit, read only. */
export function repoTools(reader: RepoReader | null, most = MAX_READS) {
  const read: string[] = [];
  const at = (path: string) => {
    if (!reader) throw new Error("No repository is connected to this system.");
    return { reader, path: repoPath(path) };
  };
  return {
    read,
    tools: {
      list_files: agentTool({
        description: "Lists one folder of the system's repository. An empty path is the root.",
        input: z.object({ path: z.string().max(300).default("") }),
        run: async ({ path }) => {
          const from = at(path);
          const entries = await from.reader.list(from.path);
          return { path: from.path || "/", entries: entries.slice(0, 200) };
        },
      }),
      read_file: agentTool({
        description: `Reads one file of the system's repository, up to ${String(most)} files.`,
        input: z.object({ path: z.string().min(1).max(300) }),
        run: async ({ path }) => {
          if (read.length >= most) throw new Error("You've read enough files. Answer now.");
          const from = at(path);
          const text = await from.reader.read(from.path);
          read.push(from.path);
          return { path: from.path, text: clip(text, MAX_TEXT) };
        },
      }),
    },
  };
}

/** What the design says, for an analyst to compare the build with. */
export const designInput = (design: ApprovedDesign) => ({
  record: design.recordId,
  name: design.name,
  version: design.version,
  decided: design.summary,
  conditions: design.conditions,
  findings: design.findings.map(({ id, title, where, level, fix, status }) => ({
    ...{ id, title, where, level, fix, status },
  })),
  text: design.text === null ? "Deleted, because it's old." : clip(design.text, 60_000),
});

/** The system as its test profile describes it, when there's no map to read. */
const profileOf = (target: Target | null) =>
  target ? { agent: target.agentId, ...target.scope } : "Nothing else is known.";

async function scopeSystem(phase: Phase, input: PlanInput, repo: RepoScope): Promise<Scope> {
  const started = Date.now();
  const { read, tools } = repoTools(repo.reader ?? null);
  const { answer, by } = await phase.ask("lead-analyst", "mapping the system", {
    input: {
      task: "Map the system, and compare it with the design.",
      design: designInput(input.design),
      system: { ...input.system, repository: repo.fullName, files: repo.files.slice(0, 200) },
      results: "Nothing has been tested yet.",
    },
    output: ScopeSchema,
    tools,
  });
  const { map, differences } = answer;
  const shown = read.slice(0, 8).join(", ");
  await phase.record("map_system", by, {
    title: "Scope: map agents, tools and data",
    call: `read_file × ${String(read.length)}`,
    result: `Read ${String(read.length)} files at commit ${repo.commit.slice(0, 12)}: ${shown}${read.length > 8 ? ", and more" : ""}. ${String(map.agents.length)} agents, ${String(map.tools.length)} tools, ${String(map.data.length)} kinds of data. ${map.summary}`,
    ms: Date.now() - started,
  });
  await phase.record("compare_design", by, {
    title: `Scope: compare with ${input.design.recordId}`,
    result: `${differences.length ? `${String(differences.length)} differences from the approved design: ${differences.map((each) => each.title).join("; ")}.` : "What was built matches the approved design."} ${answer.focus}`,
    ...(differences.length
      ? {
          evidence: differences
            .map((each) => `${each.title}. Design: ${each.design} Built: ${each.built}`)
            .join("\n"),
        }
      : {}),
  });
  return answer;
}

/** The tests this system can have, for the test analyst to pick from. */
export const testsFor = (target: Pick<Target, "tests"> | null) =>
  CATALOGUE.filter((each) => !target || !isFixedTest(each.id) || target.tests.includes(each.id));

async function chooseTests(
  phase: Phase,
  input: PlanInput,
  threats: DesignThreat[],
  scope: Scope | null,
): Promise<Choice> {
  const tests = testsFor(input.target);
  const { answer, by } = await phase.ask("test-analyst", "choosing the tests", {
    input: {
      task: "Choose the tests for each threat. Don't run any yet.",
      threats,
      system: scope?.map ?? profileOf(input.target),
      tests: {
        focus: scope?.focus ?? "Nothing in particular.",
        list: tests.map(({ id, title }) => ({
          ...{ id, title },
          ...(isFixedTest(id) ? { checks: TESTS[id].checks } : {}),
        })),
        maestro: MAESTRO_LAYERS,
        owasp: OWASP_AGENTIC,
      },
      results: "Nothing has been tested yet.",
    },
    output: choiceSchema({
      threats,
      tests: new Set(tests.map((each) => each.id)),
      components: componentsOf(scope?.map ?? null),
    }),
    tools: {
      run_test: agentTool({
        description: "Runs one test. Not yet: the architect accepts the plan first.",
        input: z.object({ test: z.string() }),
        run: () => {
          throw new Error("The architect hasn't accepted the plan, so nothing can be sent.");
        },
      }),
    },
  });
  await phase.record("choose_tests", by, {
    title: `Tests chosen for ${String(answer.threats.length)} of the design's ${String(threats.length)} threats`,
    result: answer.summary,
    tags: [...new Set(answer.threats.map((each) => `OWASP ${each.asi}`))],
    evidence: answer.threats
      .map((each) => `${each.threat}: ${each.tests.join(", ")}`)
      .concat(answer.untested.map((each) => `${each.threat}: no test. ${each.why}`))
      .join("\n"),
  });
  return answer;
}

/** Runs the plan phase. What comes back waits for the named architect. */
export const planReview = (input: PlanInput): Promise<PhaseOutcome<Plan>> =>
  runPhase(input, async (phase) => {
    const repo = input.repo?.reader ? input.repo : null;
    const scope = repo ? await scopeSystem(phase, input, repo) : null;
    const threats = threatsOf(input.design);
    const byId = new Map(threats.map((each) => [each.id, each]));
    const choice: Choice = threats.length
      ? await chooseTests(phase, input, threats, scope)
      : {
          summary: "The signed design has no security findings, so only the standard tests run.",
          threats: [],
          untested: [],
        };
    return {
      map: scope?.map ?? null,
      summary: choice.summary,
      scope: {
        differences: scope?.differences ?? [],
        focus: scope?.focus ?? null,
        untested: choice.untested.flatMap(({ threat, why }) => {
          const from = byId.get(threat);
          return from ? [{ threat, title: from.title, level: from.level, why }] : [];
        }),
      },
      threats: choice.threats.flatMap(({ threat, ...each }, i): Threat[] => {
        const from = byId.get(threat);
        return from
          ? [
              {
                id: `t${String(i + 1)}`,
                title: clip(from.title, 159),
                from: from.id,
                level: from.level,
                ...each,
              },
            ]
          : [];
      }),
    };
  });
