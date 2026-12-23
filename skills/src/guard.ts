import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { ANSWER_FILE, INPUT_FILE, RUN_PREFIX } from "./hand-out-names.ts";

// Runs before each file an agent reads or writes in Claude Code. An architect may read its own
// input and write its own answer, and nothing else. Every other agent is left alone.

const OURS = /^arch-desk:((?:chief|enterprise|domain|solution|security)-architect)$/;

interface Call {
  agent_type?: unknown;
  tool_name?: unknown;
  tool_input?: { file_path?: unknown };
}

/** null when it's none of our business. */
export function decide(call: Call): { allow: boolean; why: string } | null {
  const agent = typeof call.agent_type === "string" ? OURS.exec(call.agent_type)?.[1] : undefined;
  if (!agent) return null;
  const file = { Read: INPUT_FILE, Write: ANSWER_FILE }[String(call.tool_name)];
  const path = call.tool_input?.file_path;
  const no = { allow: false, why: "Read only your input file, and write only your answer file." };
  if (!file || typeof path !== "string") return no;
  try {
    // The folder's real place counts, so ".." or a link can't lead somewhere else.
    const folder = realpathSync(dirname(path));
    const run = dirname(folder);
    const own =
      basename(path) === file &&
      new RegExp(`^${agent}-[0-9a-f]{24}$`).test(basename(folder)) &&
      basename(run).startsWith(RUN_PREFIX) &&
      existsSync(join(run, "run.json"));
    return own ? { allow: true, why: "It's this architect's own hand-out." } : no;
  } catch {
    return no;
  }
}

/** What Claude Code reads back. Nothing at all leaves the decision to its usual rules. */
export function answerHook(text: string): string {
  let decision: ReturnType<typeof decide>;
  try {
    decision = decide(JSON.parse(text) as Call);
  } catch {
    decision = { allow: false, why: "The guard couldn't read this call." };
  }
  if (!decision) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision.allow ? "allow" : "deny",
      permissionDecisionReason: decision.why,
    },
  });
}

if (process.argv[2] === "hook") {
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += String(chunk);
  process.stdout.write(answerHook(text));
}
