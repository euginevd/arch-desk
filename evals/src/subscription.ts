import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4Content,
  LanguageModelV4FilePart,
  LanguageModelV4FunctionTool,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";
import type { LanguageModel } from "@arch-desk/engine";

// Work on the owner's own Claude plan, through Claude Code, so it doesn't use API credit: test runs,
// and everything a demo does once its switch is on (docs/decisions/009). A real install never uses
// it. It lives here and not in the engine, so only the worker's demo code and a test run can reach it.
//
// An agent's own tools never go to Claude Code. It's asked which to call, as an answer in a set
// format, and the engine checks and runs them as it always does.
//
// Each call starts Claude Code with no tools, no settings and an empty home folder that's deleted
// after. Of the environment it gets the token and the few names in PASSED, so no other key. Claude
// Code adds a little of its own around the prompt, so a score says which way it ran.

/** Made by `claude setup-token`, and kept in .env. */
export const PLAN_TOKEN = "CLAUDE_CODE_OAUTH_TOKEN";

/** The plan can't take any more for now, or refused the token. Trying again won't help. */
export class PlanStopped extends Error {}

/** What Claude Code needs to start. Everything else in the environment stays out. */
const PASSED = [
  "PATH",
  "Path",
  "SystemRoot",
  "windir",
  "ComSpec",
  "PATHEXT",
  "TEMP",
  "TMP",
  "LANG",
];

/** The parts of the SDK used here. It's optional, so its types can't be counted on. */
interface Message {
  type: string;
  error?: string;
  message?: { model?: string };
  rate_limit_info?: {
    status: string;
    resetsAt?: number;
    isUsingOverage?: boolean;
    overageInUse?: boolean;
  };
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  usage?: Record<string, unknown>;
}
type Block = Record<string, unknown>;
export type Query = (ask: {
  prompt: string | AsyncIterable<Record<string, unknown>>;
  options: Record<string, unknown>;
}) => AsyncIterable<Message>;

const sdkQuery = async (): Promise<Query> => {
  const name = "@anthropic-ai/claude-agent-sdk";
  try {
    return ((await import(name)) as { query: Query }).query;
  } catch {
    throw new PlanStopped("Claude Code isn't installed here, so nothing can use a Claude plan.");
  }
};

const said = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** A picture or a PDF, as Claude reads one. */
function fileBlock({ data, mediaType, filename }: LanguageModelV4FilePart): Block {
  if (data.type === "text") return { type: "text", text: data.text };
  if (data.type !== "data")
    throw new Error("A Claude plan can only read a file that's sent to it.");
  const source = {
    type: "base64",
    media_type: mediaType,
    data: typeof data.data === "string" ? data.data : Buffer.from(data.data).toString("base64"),
  };
  return mediaType === "application/pdf"
    ? { type: "document", source, ...(filename && { title: filename }) }
    : { type: "image", source };
}

/** The prompt: what was asked, then each step so far and what came of it. */
function wordsOf({ prompt }: LanguageModelV4CallOptions, handsOver: string | undefined) {
  const system: string[] = [];
  const blocks: Block[] = [];
  const say = (text: string) => blocks.push({ type: "text", text });
  for (const message of prompt) {
    if (message.role === "system") {
      system.push(message.content);
      continue;
    }
    for (const part of message.content) {
      if (part.type === "text") say(part.text);
      else if (part.type === "file") blocks.push(fileBlock(part));
      else if (part.type === "tool-call") {
        say(
          part.toolName === handsOver
            ? `You answered:\n${said(part.input)}`
            : `You called ${part.toolName} with:\n${said(part.input)}`,
        );
      } else if (part.type === "tool-result") {
        const came = said("value" in part.output ? part.output.value : "");
        say(
          part.toolName === handsOver
            ? `It wasn't accepted:\n${came}`
            : `${part.toolName} gave back:\n${came}`,
        );
      }
    }
  }
  return { system: system.join("\n\n"), blocks };
}

/** Words alone go as they are. With a file, they go as one message with the file in its place. */
function promptOf(blocks: Block[]): Parameters<Query>[0]["prompt"] {
  if (blocks.every((block) => block.type === "text")) {
    return blocks.map((block) => block.text as string).join("\n\n");
  }
  return (async function* () {
    yield {
      type: "user",
      message: { role: "user", content: blocks },
      parent_tool_use_id: null,
    };
    await Promise.resolve();
  })();
}

/** One format for "which tools next, and with what", from the format of each tool's input. */
function stepSchema(tools: LanguageModelV4FunctionTool[]): Record<string, unknown> {
  const defs: Record<string, unknown> = {};
  const calls = tools.map(({ name, inputSchema }, at) => {
    // What a tool's format names inside itself has to be found from the top of the whole one.
    const moved = JSON.parse(
      JSON.stringify(inputSchema, (key, value: unknown) =>
        key === "$ref" && typeof value === "string"
          ? value === "#"
            ? `#/$defs/in${String(at)}`
            : value.replace(/^#\/(?:\$defs|definitions)\//, `#/$defs/in${String(at)}-`)
          : value,
      ),
    ) as Record<string, unknown>;
    const { $defs, definitions, ...schema } = moved;
    delete schema.$schema;
    for (const [key, value] of Object.entries({ ...($defs ?? {}), ...(definitions ?? {}) })) {
      defs[`in${String(at)}-${key}`] = value;
    }
    defs[`in${String(at)}`] = schema;
    return {
      type: "object",
      properties: { tool: { const: name }, input: { $ref: `#/$defs/in${String(at)}` } },
      required: ["tool", "input"],
      additionalProperties: false,
    };
  });
  return {
    type: "object",
    properties: { calls: { type: "array", minItems: 1, items: { anyOf: calls } } },
    required: ["calls"],
    additionalProperties: false,
    $defs: defs,
  };
}

/** How to ask for a tool here, for an agent that has some of its own. */
const stepNote = (tools: LanguageModelV4FunctionTool[]) =>
  [
    "Here, you call your tools by answering with StructuredOutput: `calls` lists the ones to call now, each with its input. What they give back comes in the next message. Your tools:",
    ...tools.map(({ name, description }) => `- ${name}: ${description ?? ""}`),
  ].join("\n");

const at = (seconds: number | undefined) =>
  seconds
    ? ` It resets ${new Date(seconds * 1000).toLocaleString("en-AU", { timeZone: "Australia/Sydney", dateStyle: "medium", timeStyle: "short" })}, Sydney time.`
    : "";

/** Why this message ends the run, or null. */
function stopped({ type, error, rate_limit_info: limit }: Message): PlanStopped | null {
  if (type === "rate_limit_event" && limit) {
    // Past the plan's limits Anthropic can charge for extra use, and nobody agreed to that here.
    if (limit.isUsingOverage || limit.overageInUse) {
      return new PlanStopped("Your Claude plan is into paid extra use, so this stopped.");
    }
    if (limit.status === "rejected") {
      return new PlanStopped(`Your Claude plan's limit is reached.${at(limit.resetsAt)}`);
    }
  }
  if (type !== "assistant") return null;
  if (error === "rate_limit") return new PlanStopped("Your Claude plan's limit is reached.");
  if (error === "billing_error") return new PlanStopped("Your Claude plan can't take this.");
  if (error === "authentication_failed" || error === "oauth_org_not_allowed") {
    return new PlanStopped(
      `Claude refused the token. Run claude setup-token again and update ${PLAN_TOKEN}.`,
    );
  }
  return null;
}

interface PlanOptions {
  token: string;
  model: string;
  /** Told once the plan can't take any more, so the whole run can stop. */
  onStopped?: (why: PlanStopped) => void;
  /** A stand-in for Claude Code, in tests. */
  query?: Query;
}

/** A model on the owner's Claude plan. */
export function planModel({ token, model, onStopped, query }: PlanOptions): LanguageModel {
  async function ask(options: LanguageModelV4CallOptions) {
    if (!token) {
      const why = new PlanStopped("There's no token for a Claude plan here.");
      onStopped?.(why);
      throw why;
    }
    const tools = (options.tools ?? []).filter((each) => each.type === "function");
    // An agent with one tool only hands over its answer, so that tool's format is the answer's.
    const [only] = tools.length === 1 ? tools : [];
    const { system, blocks } = wordsOf(options, only?.name);
    // Claude Code checks the answer against this itself, and its checker doesn't take the version.
    const schema = only ? { ...only.inputSchema } : tools.length ? stepSchema(tools) : null;
    delete schema?.$schema;
    const note = only
      ? `Here, StructuredOutput is the ${only.name} tool.`
      : tools.length
        ? stepNote(tools)
        : "";
    const { reasoning } = options;
    const home = await mkdtemp(join(tmpdir(), "arch-desk-plan-"));
    const stop = new AbortController();
    const onAbort = () => {
      stop.abort();
    };
    options.abortSignal?.addEventListener("abort", onAbort, { once: true });
    if (options.abortSignal?.aborted) onAbort();
    try {
      const run = (query ?? (await sdkQuery()))({
        prompt: promptOf(blocks),
        options: {
          model,
          systemPrompt: [system, note].filter(Boolean).join("\n\n"),
          tools: [],
          settingSources: [],
          strictMcpConfig: true,
          permissionMode: "dontAsk",
          persistSession: false,
          maxTurns: 4,
          ...(schema && { outputFormat: { type: "json_schema", schema } }),
          ...(reasoning && reasoning !== "none" && reasoning !== "provider-default"
            ? { effort: reasoning === "minimal" ? "low" : reasoning }
            : { thinking: { type: "disabled" } }),
          abortController: stop,
          cwd: home,
          stderr: () => undefined,
          env: {
            ...Object.fromEntries(
              PASSED.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
            ),
            HOME: home,
            USERPROFILE: home,
            CLAUDE_CONFIG_DIR: home,
            [PLAN_TOKEN]: token,
            CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
            ...(options.maxOutputTokens && {
              CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(options.maxOutputTokens),
            }),
          },
        },
      });
      let result: Message | null = null;
      for await (const message of run) {
        const over = stopped(message);
        if (over) throw over;
        const ran = message.type === "assistant" ? message.message?.model : undefined;
        // A score has to be for the model it names.
        if (ran && !ran.startsWith("<") && !ran.startsWith(model)) {
          throw new Error(`Claude Code answered with ${ran}, not ${model}.`);
        }
        if (message.type === "result") result = message;
      }
      if (!result || result.is_error || (schema && result.structured_output === undefined)) {
        const why = result?.subtype === "success" ? result.result : result?.subtype;
        throw new Error(`Claude Code gave no answer (${(why ?? "it stopped").slice(0, 200)}).`);
      }
      const used = (name: string) => Number(result.usage?.[name] ?? 0);
      const call = (toolName: string, input: unknown): LanguageModelV4Content => ({
        type: "tool-call",
        toolCallId: crypto.randomUUID(),
        toolName,
        input: JSON.stringify(input),
      });
      const answer = result.structured_output as { calls: { tool: string; input: unknown }[] };
      const content: LanguageModelV4Content[] = only
        ? [call(only.name, answer)]
        : schema
          ? answer.calls.map((each) => call(each.tool, each.input))
          : [{ type: "text", text: result.result ?? "" }];
      const input =
        used("input_tokens") +
        used("cache_creation_input_tokens") +
        used("cache_read_input_tokens");
      const usage: LanguageModelV4Usage = {
        inputTokens: {
          total: input,
          noCache: undefined,
          cacheRead: undefined,
          cacheWrite: undefined,
        },
        outputTokens: { total: used("output_tokens"), text: undefined, reasoning: undefined },
      };
      return {
        content,
        usage,
        finishReason: {
          unified: schema ? ("tool-calls" as const) : ("stop" as const),
          raw: undefined,
        },
      };
    } catch (caught) {
      const error = new Error((caught as Error).message.replaceAll(token, "[token]"));
      if (!(caught instanceof PlanStopped)) throw error;
      onStopped?.(caught);
      throw caught;
    } finally {
      options.abortSignal?.removeEventListener("abort", onAbort);
      stop.abort();
      // Windows can hold a file for a moment after the program ends.
      await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(
        () => undefined,
      );
    }
  }

  const reached: LanguageModelV4 = {
    specificationVersion: "v4",
    provider: "claude-plan",
    modelId: model,
    supportedUrls: {},
    async doGenerate(options) {
      return { ...(await ask(options)), warnings: [] };
    },
    async doStream(options) {
      const { content, usage, finishReason } = await ask(options);
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            for (const part of content) {
              if (part.type === "tool-call") controller.enqueue(part);
              else if (part.type === "text") {
                const id = crypto.randomUUID();
                controller.enqueue({ type: "text-start", id });
                controller.enqueue({ type: "text-delta", id, delta: part.text });
                controller.enqueue({ type: "text-end", id });
              }
            }
            controller.enqueue({ type: "finish", usage, finishReason });
            controller.close();
          },
        }),
      };
    },
  };
  return reached;
}
