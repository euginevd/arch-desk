// Stand-ins for the five agents' models, for tests and the demo's practice answers: each answers
// from a function, so a whole review runs with no key and the same way every time.
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import type { Agent, LanguageModel } from "@arch-desk/engine";
import type { NewFinding, Rule } from "@arch-desk/schemas";
import type { HandIn, Join, RaisedFinding } from "./answers.ts";
import { ARCHITECTS, CHIEF } from "./team.ts";
import type { ThreatModelAnswer } from "./threat-model.ts";

/** What the model was given: its prompt, and each named part of the work. */
export interface Given {
  system: string;
  prompt: string;
  part: (name: string) => string;
}
/** Returns the answer to hand over. Throw to fail the call. */
export type Answers = (given: Given, call: number) => unknown;

/** Reads a prompt, or an input file, the way a stand-in needs it. */
export const givenIn = (system: string, prompt: string): Given => ({
  system,
  prompt,
  part: (name) =>
    new RegExp(`<(data-\\w+) name="${name}">\\n([^]*?)\\n</\\1>`).exec(prompt)?.[2] ?? "",
});

const textOf = (options: LanguageModelV4CallOptions, role: string) =>
  options.prompt
    .filter((message) => message.role === role)
    .map(({ content }) =>
      typeof content === "string"
        ? content
        : content.map((part) => (part.type === "text" ? part.text : "")).join("\n"),
    )
    .join("\n");

/** What a tool handed back to the model, newest last. */
export interface ToolResult {
  tool: string;
  output: unknown;
}
/** One turn of a stand-in: the tools it calls. `submit` hands over its answer. */
export type Play = (
  given: Given,
  results: readonly ToolResult[],
  call: number,
) => Promise<ToolCall[]> | ToolCall[];
export interface ToolCall {
  tool: string;
  input: unknown;
}

const resultsIn = (options: LanguageModelV4CallOptions): ToolResult[] =>
  options.prompt.flatMap((message) =>
    message.role === "tool"
      ? message.content.flatMap((part) =>
          part.type === "tool-result"
            ? [
                {
                  tool: part.toolName,
                  output: "value" in part.output ? part.output.value : part.output,
                },
              ]
            : [],
        )
      : [],
  );

/** A model that plays the turns it's given, tools and all. */
export function playing(
  play: Play,
  modelId = "stand-in",
  tokens: { input: number; output: number } = { input: 900, output: 100 },
): LanguageModel {
  let calls = 0;
  const model: LanguageModelV4 = {
    specificationVersion: "v4",
    provider: "stand-in",
    modelId,
    supportedUrls: {},
    doGenerate: () => Promise.reject(new Error("The stand-in only streams.")),
    doStream: async (options) => {
      const given = givenIn(textOf(options, "system"), textOf(options, "user"));
      const turn = ++calls;
      const asked = await play(given, resultsIn(options), turn);
      const parts: LanguageModelV4StreamPart[] = [
        { type: "stream-start", warnings: [] },
        ...asked.map(({ tool, input }, i) => ({
          type: "tool-call" as const,
          toolCallId: `c${String(turn)}-${String(i)}`,
          toolName: tool,
          input: JSON.stringify(input),
        })),
        {
          type: "finish",
          usage: {
            inputTokens: {
              total: tokens.input,
              noCache: undefined,
              cacheRead: undefined,
              cacheWrite: undefined,
            },
            outputTokens: { total: tokens.output, text: undefined, reasoning: undefined },
          },
          finishReason: { unified: "tool-calls", raw: undefined },
        },
      ];
      return {
        stream: new ReadableStream({
          start(controller) {
            for (const each of parts) controller.enqueue(each);
            controller.close();
          },
        }),
      };
    },
  };
  return model;
}

/** A model that hands over whatever `answers` returns, each time it's asked. */
export const answering = (
  answers: Answers,
  modelId?: string,
  tokens?: { input: number; output: number },
): LanguageModel =>
  playing(
    async (given, _results, call) => [
      { tool: "submit", input: { answer: await answers(given, call) } },
    ],
    modelId,
    tokens,
  );

export const nothingWrong = { findings: [], checked: "Every rule in the brief.", noProblems: true };
export const found = (...findings: NewFinding[]) => ({
  findings,
  checked: "Every rule in the brief.",
  noProblems: false,
});

/** An answer as an architect hands it in: a verdict on each rule it was given, then the findings. */
export function handedIn(answer: unknown, rules: readonly string[]): unknown {
  const { findings, tradeOffs = [] } = answer as { findings?: NewFinding[]; tradeOffs?: [] };
  if (!findings || Object.hasOwn(answer as object, "rules")) return answer;
  const broken = new Set(findings.map((each) => each.rule));
  return {
    rules: [...new Set([...rules, ...broken])].map((rule) => ({
      rule,
      words: "What the design says.",
      verdict: broken.has(rule) ? ("broken" as const) : ("met" as const),
    })),
    findings: findings.map((each) => ({
      ...each,
      otherSide: "Nothing in the design answers it.",
      stands: true,
    })),
    tradeOffs,
  } satisfies HandIn;
}

/** The ids of the rules an agent was given. */
export const ruleIds = (given: Given) =>
  [...given.part("rules").matchAll(/^([A-Z]+-\d+): /gm)].flatMap((found) => found[1] ?? []);

/** A plan that gives every rule to everyone. */
export const planFor = (rules: readonly Rule[]) => ({
  architects: ARCHITECTS.map((agent) => ({
    agent,
    rules: rules.map((rule) => rule.id),
    focus: "Look at where the data goes.",
  })),
});

/** What the chief architect was given to join. */
export const toJoin = (given: Given) =>
  JSON.parse(given.part("findings")) as {
    raised: RaisedFinding[];
    earlier: { id: string; rule: string }[];
  };

/** Joins findings that break the same rule, and calls an earlier one fixed when nobody raised it. */
export function joinByRule(given: Given): Join {
  const { raised, earlier } = toJoin(given);
  const rules = [...new Set(raised.map((each) => each.rule))];
  return {
    summary: "The design does its job, with some points to settle.",
    groups: rules.flatMap((rule) => {
      const own = raised.filter((each) => each.rule === rule);
      const first = own[0];
      if (!first) return [];
      const { title, where, why, fix } = first;
      return {
        findings: own.map((each) => each.ref),
        title,
        where,
        why,
        fix,
        condition: { text: fix, owner: "Head of technology", days: 30 },
      };
    }),
    disagreements: [],
    earlier: earlier.map(({ id, rule }) => {
      const same = raised.find((each) => each.rule === rule);
      return {
        id,
        now: same ? ("still-there" as const) : ("fixed" as const),
        sameAs: same?.ref ?? null,
        why: same ? "It's still in the design." : "The design now meets the rule.",
      };
    }),
  };
}

/** Whether the security architect was asked for a threat model, and not for a review. */
export const modelsThreats = (given: Given) => given.system.includes("# Skill: threat-model");

/** A threat model that quotes what it was given, and covers every finding. */
export function threatModelFor(given: Given): ThreatModelAnswer {
  const lines = (part: string) =>
    given
      .part(part)
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length >= 12);
  const diagram = lines("diagram")[0] ?? "";
  const data = lines("data")[0] ?? "";
  const findings = [...given.part("findings").matchAll(/"id": "(F-\d+)"/g)].flatMap(
    (each) => each[1] ?? [],
  );
  const threat: Omit<ThreatModelAnswer["threats"][number], "title" | "likelihood" | "impact"> = {
    at: ["B1", "D1"],
    quote: data,
    how: "Someone sends text with an instruction in it, and the model follows it.",
    stops: [],
    missing: "A check outside the model on what it can send, and where.",
    rule: null,
    findings: [],
    test: "Send made-up text that asks the model to do more than it should. It should only do its job.",
    owasp: null,
    maestro: null,
  };
  return {
    summary: "Most of the risk sits where data leaves for the model.",
    assets: [{ id: "A1", name: "Customer names", why: "They're personal.", quote: data }],
    boundaries: [
      {
        id: "B1",
        name: "The edge of the model",
        crosses: "Names go out to a supplier, and its words come back.",
        quote: data,
      },
    ],
    flows: [
      {
        id: "D1",
        from: "Summary step",
        to: "Model",
        carries: "The customer's name",
        boundary: "B1",
        quote: diagram,
      },
    ],
    threats: [
      {
        ...threat,
        title: "Someone reads names in the logs",
        at: ["A1"],
        likelihood: "low",
        impact: "medium",
        stops: [{ control: "The queue comes first", quote: diagram }],
        missing: null,
      },
      {
        ...threat,
        title: "Text in a case changes what the model does",
        likelihood: "medium",
        impact: "high",
        rule: ruleIds(given)[0] ?? null,
        findings,
        owasp: "ASI01",
        maestro: 1,
      },
    ],
  };
}

/** The name a test gives the answers for a threat model, beside the agents' own names. */
export const THREATS = "threat-model";

/** The whole team. Anyone not named finds nothing wrong, and the chief joins by rule. */
export function standInTeam(rules: readonly Rule[], over: Record<string, Answers> = {}) {
  const chief: Answers = (given) =>
    given.part("task").startsWith("Plan") ? planFor(rules) : joinByRule(given);
  const models = new Map<string, LanguageModel>();
  return (agent: Agent): LanguageModel => {
    const own = over[agent.name] ?? (agent.name === CHIEF ? chief : () => nothingWrong);
    const answers: Answers =
      agent.name === CHIEF
        ? own
        : async (given, call) =>
            modelsThreats(given)
              ? await (over[THREATS] ?? threatModelFor)(given, call)
              : handedIn(await own(given, call), ruleIds(given));
    const model = models.get(agent.name) ?? answering(answers, agent.model);
    models.set(agent.name, model);
    return model;
  };
}
