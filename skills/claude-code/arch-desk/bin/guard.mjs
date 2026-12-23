// skills/src/guard.ts
import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

// skills/src/hand-out-names.ts
var RUN_PREFIX = "arch-desk-run-";
var INPUT_FILE = "input.md";
var ANSWER_FILE = "answer.json";

// skills/src/guard.ts
var OURS = /^arch-desk:((?:chief|enterprise|domain|solution|security)-architect)$/;
function decide(call) {
  const agent = typeof call.agent_type === "string" ? OURS.exec(call.agent_type)?.[1] : void 0;
  if (!agent) return null;
  const file = { Read: INPUT_FILE, Write: ANSWER_FILE }[String(call.tool_name)];
  const path = call.tool_input?.file_path;
  const no = { allow: false, why: "Read only your input file, and write only your answer file." };
  if (!file || typeof path !== "string") return no;
  try {
    const folder = realpathSync(dirname(path));
    const run = dirname(folder);
    const own = basename(path) === file && new RegExp(`^${agent}-[0-9a-f]{24}$`).test(basename(folder)) && basename(run).startsWith(RUN_PREFIX) && existsSync(join(run, "run.json"));
    return own ? { allow: true, why: "It's this architect's own hand-out." } : no;
  } catch {
    return no;
  }
}
function answerHook(text) {
  let decision;
  try {
    decision = decide(JSON.parse(text));
  } catch {
    decision = { allow: false, why: "The guard couldn't read this call." };
  }
  if (!decision) return "";
  return JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: decision.allow ? "allow" : "deny",
      permissionDecisionReason: decision.why
    }
  });
}
if (process.argv[2] === "hook") {
  let text = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) text += String(chunk);
  process.stdout.write(answerHook(text));
}
export {
  answerHook,
  decide
};
