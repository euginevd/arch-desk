import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { architectureTeam } from "@arch-desk/architecture";
import { type Agent, AGENTS_FOLDER, checkReleases } from "@arch-desk/engine";
import { agentWords } from "@arch-desk/schemas";
import { build } from "esbuild";
import { stringify } from "yaml";
import { houseRules } from "./src/agent-text.ts";

// Makes one plugin for each coding agent: npm run skills:build. The agents come from the released
// versions in agents/, and the command is the web app's own code in one file. Nothing
// in a plugin's folder is written by hand, and a test fails when one is out of date.

const here = fileURLToPath(new URL("./", import.meta.url));
const root = join(here, "..");

/** Raise it whenever a plugin changes. People keep the version they have until it does. */
export const VERSION = "0.1.0";
const ABOUT = {
  name: "arch-desk",
  version: VERSION,
  description:
    "Five AI reviewers check a design against your organisation's own rules, and draft the decision for a named reviewer to sign.",
  author: { name: "arch-desk" },
  repository: "https://github.com/euginevd/arch-desk",
  license: "MIT",
};

type Files = Map<string, string>;
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const read = (path: string) => readFileSync(path, "utf8");

/** Bundles one entry into plain JavaScript for Node, with every package it uses inside. */
async function bundle(entry: string, define: Record<string, string>) {
  const made = await build({
    entryPoints: [join(here, "src", entry)],
    absWorkingDir: root,
    bundle: true,
    write: false,
    platform: "node",
    target: "node22",
    format: "esm",
    metafile: true,
    legalComments: "none",
    // One of the packages is in the older module format, and asks for Node's own parts this way.
    ...(entry === "bin.ts" && {
      banner: {
        js: 'import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);',
      },
    }),
    define,
    plugins: [
      {
        // The engine can also call a model itself. The coding agent does that here, so those
        // packages are left out, and the test checks that they are.
        name: "no-model-packages",
        setup(it) {
          it.onResolve({ filter: /^(ai|@ai-sdk\/.*)$/ }, () => ({
            path: "none",
            namespace: "no-model",
            sideEffects: false,
          }));
          it.onLoad({ filter: /.*/, namespace: "no-model" }, () => ({
            contents: "module.exports = {}",
          }));
          // Error messages in 50 languages. English is all the command speaks.
          it.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.js$/ }, () => ({
            contents: 'export { default as en } from "./en.js";',
          }));
        },
      },
    ],
  });
  const code = made.outputFiles[0]?.text ?? "";
  const packages = Object.values(made.metafile.outputs)
    .flatMap((output) => Object.entries(output.inputs))
    .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
    .flatMap(([path]) => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1] ?? []);
  return { code, packages: [...new Set(packages)].sort() };
}

/** The packages inside the bundle, with their licences, which ask to travel with the code. */
function notices(packages: string[]): string {
  const each = packages.map((name) => {
    const at = join(root, "node_modules", name);
    const { version } = JSON.parse(read(join(at, "package.json"))) as { version: string };
    const file = readdirSync(at).find((entry) => /^licen[cs]e/i.test(entry));
    if (!file) throw new Error(`${name} has no licence file`);
    return `${name} ${version}\n\n${read(join(at, file)).trim()}`;
  });
  return `arch-desk.mjs includes these packages.\n\n${each.join("\n\n---\n\n")}\n`;
}

/** The released files of each agent, laid out the way the engine loads a team. */
function team(): { files: Files; agents: Agent[] } {
  const problems = checkReleases(AGENTS_FOLDER);
  if (problems.length) throw new Error(problems.join("\n"));
  const five = architectureTeam().agents;
  const lock = JSON.parse(read(join(AGENTS_FOLDER, "agents.lock.json"))) as Record<string, object>;
  const own = Object.fromEntries(Object.entries(lock).filter(([name]) => five.has(name)));
  const files: Files = new Map([["agents.lock.json", json(own)]]);
  const agents: Agent[] = [];
  for (const [name, { current }] of five) {
    agents.push(current);
    const from = join(AGENTS_FOLDER, name, "versions", current.version);
    for (const path of readdirSync(from, { recursive: true, encoding: "utf8" })) {
      if (/\.(md|yaml)$/.test(path)) {
        files.set(`${name}/${path.split(sep).join("/")}`, read(join(from, path)));
      }
    }
  }
  return { files, agents };
}

/** One reviewer as an agent of the plugin. It gets no tool but reading and writing files. */
const agentPage = (agent: Agent, extra: object) =>
  `---\n${stringify({
    name: agent.name,
    description: `The ${agentWords(agent.name)} in an arch-desk review (${agent.ref}). Only the review-design skill starts it, with an input file from the arch-desk command.`,
    tools: "Read, Write",
    ...extra,
  })}---\n\n${agent.system}\n\n${houseRules}\n`;

interface Tool {
  folder: string;
  /** Its name in the draft. */
  name: string;
  manifest: [path: string, body: object];
  /** How a skill says where the command is. */
  command: string;
  run: string;
  /** Who does each hand-out. */
  handOut: string;
  /** More front matter for its agents, or null when its plugins can't bring any. */
  agents: object | null;
}

const NEEDS = "It needs Node.js 22 or later, and nothing else.";
const beside = `The command is \`arch-desk/bin/arch-desk.mjs\`, in this plugin's folder. That's two folders above the one this file is in. Use its full path in place of \`<plugin>\` below. ${NEEDS}`;
const ASK = `"Read <input> and do the work in it. Write your answer to <answer>."`;
const TOGETHER =
  "When there are several, start them together if you can, or one after another. Give each one nothing else, and don't add advice of your own.";

export const TOOLS: Tool[] = [
  {
    folder: "claude-code",
    name: "Claude Code",
    manifest: [".claude-plugin/plugin.json", ABOUT],
    command: `The command is in this plugin. ${NEEDS}`,
    run: 'node "${CLAUDE_PLUGIN_ROOT}/arch-desk/bin/arch-desk.mjs"',
    handOut: `For each one, start a new subagent of the type \`arch-desk:<agent>\`, such as \`arch-desk:security-architect\`, with only this prompt: ${ASK} ${TOGETHER}`,
    agents: { model: "inherit", maxTurns: 20, omitClaudeMd: true },
  },
  {
    folder: "codex",
    name: "Codex",
    manifest: ["plugin.json", ABOUT],
    command: beside,
    run: 'node "<plugin>/arch-desk/bin/arch-desk.mjs"',
    handOut: `For each one, start a new subagent with none of this conversation, and only this prompt: ${ASK} The input file says who it is. ${TOGETHER}`,
    agents: null,
  },
  {
    folder: "grok-build",
    name: "Grok Build",
    manifest: ["plugin.json", ABOUT],
    command: beside,
    run: 'node "<plugin>/arch-desk/bin/arch-desk.mjs"',
    handOut: `For each one, start a new subagent of the type \`arch-desk:<agent>\`, such as \`arch-desk:security-architect\`, with only this prompt: ${ASK} ${TOGETHER}`,
    agents: { mcpInheritance: "none" },
  },
];

/** Every file of every plugin, by its path from the top of the repo. */
export async function plugins(): Promise<Files> {
  const all: Files = new Map();
  const { files, agents } = team();
  const guard = await bundle("guard.ts", {});
  for (const tool of TOOLS) {
    const put = (path: string, text: string) => all.set(`skills/${tool.folder}/${path}`, text);
    put(tool.manifest[0], json(tool.manifest[1]));
    put("LICENSE", read(join(root, "LICENSE")));

    const { code, packages } = await bundle("bin.ts", {
      PLUGIN_TOOL: JSON.stringify(tool.name),
      PLUGIN_VERSION: JSON.stringify(VERSION),
    });
    put(
      "arch-desk/bin/arch-desk.mjs",
      `// Made by npm run skills:build. Don't edit it. The source is in skills/src and packages.\n${code}`,
    );
    put("arch-desk/bin/THIRD-PARTY.txt", notices(packages));
    for (const [path, text] of files) put(`arch-desk/${path}`, text);

    for (const skill of ["connect", "review-design"]) {
      const text = read(join(here, "templates", `${skill}.md`))
        .replaceAll("{{COMMAND}}", () => tool.command)
        .replaceAll("{{RUN}}", () => tool.run)
        .replaceAll("{{WHOLE}}", tool.agents ? "" : " --whole-input")
        .replaceAll("{{HAND_OUT}}", () => tool.handOut);
      put(`skills/${skill}/SKILL.md`, text);
    }
    if (tool.agents) {
      for (const agent of agents) put(`agents/${agent.name}.md`, agentPage(agent, tool.agents));
    }
    if (tool.folder === "claude-code") {
      put("arch-desk/bin/guard.mjs", guard.code);
      const command = 'node "${CLAUDE_PLUGIN_ROOT}/arch-desk/bin/guard.mjs" hook';
      put(
        "hooks/hooks.json",
        json({
          description: "Keeps each AI reviewer to its own input and answer files.",
          hooks: {
            PreToolUse: [
              { matcher: "Read|Write", hooks: [{ type: "command", command, timeout: 10 }] },
            ],
          },
        }),
      );
    }
  }

  // Where each tool looks for plugins when someone adds this repo. Grok Build takes the folder.
  const owner = { name: "arch-desk" };
  const { name, description } = ABOUT;
  all.set(
    ".claude-plugin/marketplace.json",
    json({
      name,
      owner,
      description,
      plugins: [{ name, source: "./skills/claude-code", description }],
    }),
  );
  all.set(
    ".agents/plugins/marketplace.json",
    json({
      name,
      plugins: [
        {
          name,
          source: { source: "local", path: "./skills/codex" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Productivity",
        },
      ],
    }),
  );
  return all;
}

/** What's different from what the build would make. Empty when it's up to date. */
export async function outOfDate(): Promise<string[]> {
  const made = await plugins();
  const wrong = [...made].flatMap(([path, text]) =>
    existsSync(join(root, path)) && read(join(root, path)) === text ? [] : [path],
  );
  for (const { folder } of TOOLS) {
    if (!existsSync(join(here, folder))) continue;
    for (const entry of readdirSync(join(here, folder), { recursive: true, withFileTypes: true })) {
      const path = relative(root, join(entry.parentPath, entry.name)).split(sep).join("/");
      if (!entry.isDirectory() && !made.has(path)) wrong.push(path);
    }
  }
  return wrong;
}

if (import.meta.main) {
  const made = await plugins();
  for (const { folder } of TOOLS) rmSync(join(here, folder), { recursive: true, force: true });
  for (const [path, text] of made) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  console.log(`Made ${TOOLS.map((tool) => `skills/${tool.folder}`).join(", ")}.`);
}
