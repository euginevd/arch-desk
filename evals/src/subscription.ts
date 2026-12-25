import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LanguageModelV4, LanguageModelV4CallOptions } from "@ai-sdk/provider";
import type { LanguageModel } from "@arch-desk/engine";

// Work on the owner's own Claude plan, through Claude Code, so it doesn't use API credit: test runs,
// and writing help in a demo (docs/decisions/0079). The app's reviews always use an API key. It lives
// here and not in the engine, so only the worker's demo code and a test run can reach it.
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
export type Query = (ask: {
  prompt: string;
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

/** The prompt as words: what was asked, then each try so far and what was wrong with it. */
function wordsOf({ prompt }: LanguageModelV4CallOptions): { system: string; text: string } {
  const system: string[] = [];
  const text: string[] = [];
  for (const message of prompt) {
    if (message.role === "system") {
      system.push(message.content);
      continue;
    }
    for (const part of message.content) {
      if (part.type === "text") text.push(part.text);
      else if (part.type === "file") throw new Error("A test on a Claude plan can't read files.");
      else if (part.type === "tool-call") text.push(`You answered:\n${said(part.input)}`);
      else if (part.type === "tool-result") {
        text.push(`It wasn't accepted:\n${said("value" in part.output ? part.output.value : "")}`);
      }
    }
  }
  return { system: system.join("\n\n"), text: text.join("\n\n") };
}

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

/** A model on the owner's Claude plan. It works for an agent whose only tool hands over its answer. */
export function planModel({ token, model, onStopped, query }: PlanOptions): LanguageModel {
  async function ask(options: LanguageModelV4CallOptions) {
    const [submit, ...others] = options.tools ?? [];
    if (submit?.type !== "function" || others.length) {
      throw new Error("Only an agent with no tools of its own can be tested on a Claude plan.");
    }
    const { system, text } = wordsOf(options);
    // Claude Code checks the answer against this itself, and its checker doesn't take the version.
    const schema = { ...submit.inputSchema };
    delete schema.$schema;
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
        prompt: text,
        options: {
          model,
          systemPrompt: `${system}\n\nHere, StructuredOutput is the ${submit.name} tool.`,
          tools: [],
          settingSources: [],
          strictMcpConfig: true,
          permissionMode: "dontAsk",
          persistSession: false,
          maxTurns: 4,
          outputFormat: { type: "json_schema", schema },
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
      if (!result || result.is_error || result.structured_output === undefined) {
        const why = result?.subtype === "success" ? result.result : result?.subtype;
        throw new Error(`Claude Code gave no answer (${(why ?? "it stopped").slice(0, 200)}).`);
      }
      const used = (name: string) => Number(result.usage?.[name] ?? 0);
      return {
        tool: submit.name,
        input: JSON.stringify(result.structured_output),
        tokens: {
          input:
            used("input_tokens") +
            used("cache_creation_input_tokens") +
            used("cache_read_input_tokens"),
          output: used("output_tokens"),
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
    doGenerate: () => Promise.reject(new Error("This one only streams.")),
    async doStream(options) {
      const { tool, input, tokens } = await ask(options);
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({
              type: "tool-call",
              toolCallId: crypto.randomUUID(),
              toolName: tool,
              input,
            });
            controller.enqueue({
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
            });
            controller.close();
          },
        }),
      };
    },
  };
  return reached;
}
