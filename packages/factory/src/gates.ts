import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { steering } from "@arch-desk/checks";
import type { Level } from "@arch-desk/schemas";
import { ESLint, type Linter } from "eslint";
import { program } from "./program.ts";
import { runTests, type TestRun } from "./sandbox.ts";

// The security gate. Each check is an existing scanner, run by code, and a high finding stops the
// change. A scan that can't run fails its gate: nothing passes because nobody looked. It works on any
// folder, so it can check a repository the factory didn't build.

export const GATES = {
  code: "Code",
  secrets: "Secrets",
  dependencies: "Dependencies",
  infrastructure: "Infrastructure",
  instructions: "AI instructions",
  tests: "Tests",
  review: "Security review",
} as const;
export type GateId = keyof typeof GATES;
/** The ones that run on any repository. The other two need a spec. */
export const SCANS = ["code", "secrets", "dependencies", "infrastructure", "instructions"] as const;
export type ScanId = (typeof SCANS)[number];

export interface GateFinding {
  level: Level;
  title: string;
  /** The file, with a line when there is one. */
  where: string;
  /** What's wrong, or what to do about it. */
  detail: string;
  /** The scanner's own name for it. */
  rule: string;
}
export interface GateResult {
  gate: GateId;
  passed: boolean;
  findings: GateFinding[];
  /** Why it didn't run, when it didn't. */
  problem: string | null;
  /** What it covered, and what it couldn't. */
  covered: string;
}

const gate = (
  id: GateId,
  findings: GateFinding[],
  covered: string,
  problem: string | null = null,
): GateResult => ({
  gate: id,
  passed: problem === null && !findings.some(({ level }) => level === "high"),
  findings: [...findings].sort((a, b) => ORDER[a.level] - ORDER[b.level]),
  problem,
  covered,
});
const ORDER: Record<Level, number> = { high: 0, medium: 1, low: 2 };
const line = (text: string, most = 300) => text.replace(/\s+/g, " ").trim().slice(0, most);

/** Folders that hold other people's code or something built. Dependencies have their own scan. */
const SKIPPED = new Set(
  ".git node_modules .venv venv dist build coverage .next .terraform __pycache__".split(" "),
);
async function filesIn(folder: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (at: string) => {
    for (const each of await readdir(at, { withFileTypes: true })) {
      if (found.length >= 5000) return;
      const path = join(at, each.name);
      // A link could lead anywhere, so it's never followed.
      if (each.isSymbolicLink()) continue;
      if (each.isDirectory()) {
        if (!SKIPPED.has(each.name)) await walk(path);
      } else if (each.isFile()) found.push(path);
    }
  };
  await walk(folder);
  return found.sort();
}
const short = (folder: string, path: string) => relative(folder, path).replace(/\\/g, "/");

const RISKY: Linter.RulesRecord = {
  "no-eval": "error",
  "no-implied-eval": "error",
  "no-new-func": "error",
  "no-script-url": "error",
  "no-restricted-syntax": [
    "error",
    {
      selector:
        "CallExpression[callee.property.name=/^(exec|execSync)$/] > TemplateLiteral.arguments[expressions.length>0]",
      message: "A command or a query put together from values. Pass the values separately.",
    },
    {
      selector:
        "CallExpression[callee.name=/^(exec|execSync)$/] > TemplateLiteral.arguments[expressions.length>0]",
      message: "A command put together from values. Use execFile with a list.",
    },
    {
      selector:
        "CallExpression[callee.property.name=/^(query|prepare|raw)$/] > TemplateLiteral.arguments[expressions.length>0]",
      message: "A query put together from values. Pass the values as parameters.",
    },
    {
      selector:
        "CallExpression[callee.property.name=/^(query|prepare|raw)$/] > BinaryExpression.arguments[operator='+']",
      message: "A query put together from values. Pass the values as parameters.",
    },
    {
      selector: "Property[key.name='rejectUnauthorized'][value.value=false]",
      message: "It accepts any certificate, so anyone on the way can read the traffic.",
    },
    {
      selector: "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]",
      message: "Words put straight into the page can be a script. Use textContent.",
    },
  ],
};
/** More for an app the factory builds, where everything it needs is handed to it. */
const STRICT: Linter.RulesRecord = {
  "no-undef": "error",
  "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  "no-restricted-imports": [
    "error",
    {
      patterns: [
        {
          regex: "^(?!\\.{1,2}/|node:(?:test|assert|assert/strict|crypto|util)$)",
          message: "The app can't use this one. The README says what it's given.",
        },
      ],
    },
  ],
};
const GIVEN = Object.fromEntries(
  ["URL", "URLSearchParams", "structuredClone", "TextEncoder", "TextDecoder", "Intl"].map(
    (name) => [name, "readonly" as const],
  ),
);

async function typescriptParser(): Promise<Linter.Parser | null> {
  try {
    // Only where it's installed. The report says when it isn't.
    const name = "typescript-eslint";
    return ((await import(name)) as { parser: Linter.Parser }).parser;
  } catch {
    return null;
  }
}

/** Reads the code for known risky patterns. `built`: an app of the factory's, so it's stricter. */
export async function codeGate(folder: string, built: boolean): Promise<GateResult> {
  const all = (await filesIn(folder)).map((path) => short(folder, path));
  const parser = built ? null : await typescriptParser();
  const js = /\.(?:js|mjs|cjs|jsx)$/;
  const ts = /\.(?:ts|mts|cts|tsx)$/;
  const read = all.filter((name) => js.test(name) || (parser && ts.test(name)));
  const unread = new Map<string, number>();
  for (const name of all) {
    const kind = extname(name);
    if (/\.(?:py|java|go|rb|cs|php|rs|kt|sh|ps1)$/.test(name) || (!parser && ts.test(name))) {
      unread.set(kind, (unread.get(kind) ?? 0) + 1);
    }
  }
  const eslint = new ESLint({
    cwd: folder,
    overrideConfigFile: true,
    allowInlineConfig: false,
    ignore: false,
    errorOnUnmatchedPattern: false,
    overrideConfig: [
      {
        files: ["**/*.{js,mjs,cjs,jsx}"],
        languageOptions: {
          ecmaVersion: "latest",
          parserOptions: { ecmaFeatures: { jsx: true } },
          globals: GIVEN,
        },
        rules: RISKY,
      },
      ...(parser
        ? [{ files: ["**/*.{ts,mts,cts,tsx}"], languageOptions: { parser }, rules: RISKY }]
        : []),
      ...(built ? [{ files: ["src/**/*.js", "test/**/*.js"], rules: STRICT }] : []),
    ],
  });
  const findings: GateFinding[] = [];
  for (const name of read) {
    const text = await readFile(join(folder, name), "utf8");
    if (text.length > 1_000_000) continue;
    const [result] = await eslint.lintText(text, { filePath: join(folder, name) });
    for (const { message, line: at, ruleId } of result?.messages ?? []) {
      findings.push({
        level: "high",
        title: line(message),
        where: `${name}:${String(at)}`,
        detail: "Change the code so it doesn't need this.",
        rule: ruleId ?? "unreadable",
      });
    }
  }
  const missed = [...unread].map(([kind, count]) => `${String(count)} ${kind}`).join(", ");
  return gate(
    "code",
    findings,
    `${String(read.length)} JavaScript${parser ? " and TypeScript" : ""} files.${missed ? ` Not checked, because there's no scanner for them here: ${missed} files.` : ""}`,
  );
}

const SECRETS = fileURLToPath(new URL("../sandbox/secrets.toml", import.meta.url));
interface Leak {
  RuleID: string;
  Description: string;
  File: string;
  StartLine: number;
}
/** Keys and passwords left in the files, and in the history when it's a Git repository. */
export async function secretsGate(folder: string, signal?: AbortSignal): Promise<GateResult> {
  const git = await stat(join(folder, ".git")).then(
    () => true,
    () => false,
  );
  const findings = new Map<string, GateFinding>();
  for (const way of git ? ["dir", "git"] : ["dir"]) {
    const ran = await program(
      "gitleaks",
      [
        ...[way, folder, "--no-banner", "--redact", "--exit-code=0", `--config=${SECRETS}`],
        ...["--ignore-gitleaks-allow", `--gitleaks-ignore-path=${SECRETS}`],
        ...["--report-format=json", "--report-path=-"],
      ],
      { cwd: tmpdir(), seconds: 300, signal },
    );
    const leaks = ran.code === 0 ? (parsed(ran.out || "[]") as Leak[] | null) : null;
    if (!leaks) return gate("secrets", [], "", cantRun("The secret scanner", ran));
    for (const leak of leaks) {
      const name =
        leak.File.includes(":") || leak.File.startsWith("/")
          ? short(folder, leak.File)
          : leak.File.replace(/\\/g, "/");
      // Something installed for development isn't part of the repository.
      if (name.split("/").some((part) => part === "node_modules" || part === ".venv")) continue;
      const where = `${name}:${String(leak.StartLine)}`;
      findings.set(`${leak.RuleID} ${where}`, {
        level: "high",
        title: "A secret is in the repository",
        where,
        detail: `${line(leak.Description)} Cancel it, then take it out.`,
        rule: leak.RuleID,
      });
    }
  }
  return gate(
    "secrets",
    [...findings.values()],
    git ? "Every file, and the whole history." : "Every file.",
  );
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
const cantRun = (what: string, ran: { missing: boolean; late: boolean; err: string }) =>
  ran.missing
    ? `${what} isn't installed on this server.`
    : ran.late
      ? `${what} ran out of time.`
      : `${what} stopped with an error: ${line(ran.err) || "it didn't say why"}`;

interface TrivyReport {
  Results?: {
    Target: string;
    Type?: string;
    Vulnerabilities?: {
      VulnerabilityID: string;
      PkgName: string;
      InstalledVersion?: string;
      FixedVersion?: string;
      Title?: string;
      Severity: string;
    }[];
    Misconfigurations?: {
      ID: string;
      Title: string;
      Message: string;
      Resolution?: string;
      Severity: string;
      CauseMetadata?: { StartLine?: number };
    }[];
  }[];
}
const levelOf = (severity: string): Level =>
  severity === "CRITICAL" || severity === "HIGH"
    ? "high"
    : severity === "MEDIUM"
      ? "medium"
      : "low";

/** Runs the scanner that knows packages and infrastructure. It sends nothing about the repository. */
async function trivy(
  folder: string,
  args: readonly string[],
  fresh: boolean,
  signal?: AbortSignal,
) {
  // Its own folder, so a settings or ignore file in the repository isn't picked up.
  const empty = await mkdtemp(join(tmpdir(), "gate-"));
  try {
    return await program(
      "trivy",
      [
        ...[
          "fs",
          "--quiet",
          "--disable-telemetry",
          "--skip-version-check",
          "--skip-java-db-update",
        ],
        ...["--skip-dirs=**/node_modules", "--skip-dirs=**/.venv"],
        ...(fresh ? [] : ["--skip-db-update", "--skip-check-update"]),
        ...args,
        folder,
      ],
      { cwd: empty, seconds: 300, signal },
    );
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
}

export interface ScanOptions {
  /** Fetch the scanner's newest list of known problems first. Left out, it uses the one it has. */
  fresh?: boolean;
  signal?: AbortSignal;
}

/** Known problems in packages, and mistakes in infrastructure files. One run does both. */
export async function packageGates(folder: string, opts: ScanOptions = {}): Promise<GateResult[]> {
  const ran = await trivy(
    folder,
    ["--scanners=vuln,misconfig", "--include-dev-deps", "--format=json"],
    opts.fresh === true,
    opts.signal,
  );
  const report = ran.code === 0 ? (parsed(ran.out) as TrivyReport | null) : null;
  if (!report) {
    const why = cantRun("The package and infrastructure scanner", ran);
    return [gate("dependencies", [], "", why), gate("infrastructure", [], "", why)];
  }
  const results = report.Results ?? [];
  const packages = results.flatMap(({ Target, Vulnerabilities = [] }) =>
    Vulnerabilities.map((each): GateFinding => ({
      level: levelOf(each.Severity),
      title: `${each.PkgName} ${each.InstalledVersion ?? ""} has a known problem`.replace(
        "  ",
        " ",
      ),
      where: Target,
      detail:
        `${line(each.Title ?? "")} ${each.FixedVersion ? `Move to ${each.FixedVersion}.` : "There's no fixed version yet."}`.trim(),
      rule: each.VulnerabilityID,
    })),
  );
  const settings = results.flatMap(({ Target, Misconfigurations = [] }) =>
    Misconfigurations.map((each): GateFinding => ({
      level: levelOf(each.Severity),
      title: line(each.Title),
      where: each.CauseMetadata?.StartLine
        ? `${Target}:${String(each.CauseMetadata.StartLine)}`
        : Target,
      detail: line(each.Resolution ?? each.Message),
      rule: each.ID,
    })),
  );
  const names = (await filesIn(folder)).map((path) => short(folder, path));
  const locks = names.filter((name) =>
    /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|uv\.lock|poetry\.lock|requirements[^/]*\.txt|Pipfile\.lock|go\.sum|Cargo\.lock|pom\.xml|Gemfile\.lock)$/.test(
      name,
    ),
  );
  const infra = names.filter((name) => /\.tf$|(?:^|\/)Dockerfile[^/]*$/.test(name));
  return [
    gate(
      "dependencies",
      packages,
      locks.length ? `The packages in ${locks.join(", ")}.` : "It has no list of packages.",
    ),
    gate(
      "infrastructure",
      settings,
      infra.length
        ? `${String(infra.length)} Terraform and container files.`
        : "It has no Terraform or container files.",
    ),
  ];
}

/** What the app is made of, in the CycloneDX format. Null when the scanner can't say. */
export async function partsList(folder: string, signal?: AbortSignal): Promise<string | null> {
  const ran = await trivy(folder, ["--format=cyclonedx"], false, signal);
  return ran.code === 0 && parsed(ran.out) ? ran.out : null;
}

/** Words in the files that are aimed at an AI reading them. */
export async function instructionsGate(folder: string, built: boolean): Promise<GateResult> {
  const names = (await filesIn(folder)).filter(
    (path) =>
      /\.(?:js|mjs|cjs|jsx|ts|tsx|py|md|txt|html|json|ya?ml|tf)$/.test(path) &&
      !/lock\.json$/.test(path),
  );
  const findings: GateFinding[] = [];
  let read = 0;
  for (const path of names) {
    const text = await readFile(path, "utf8");
    if (text.length > 200_000) continue;
    read += 1;
    for (const { quote, hidden } of steering(text)) {
      findings.push({
        // A test or a prompt can hold such words for a good reason, so on any repo a person looks.
        level: built || hidden ? "high" : "medium",
        title: hidden ? "Hidden words aimed at an AI" : "Words aimed at an AI",
        where: short(folder, path),
        detail: `"${line(quote, 200)}"`,
        rule: "ai-instruction",
      });
    }
  }
  return gate("instructions", findings, `${String(read)} text and code files.`);
}

/** Every scan that works on any repository, at once. */
export async function scan(
  folder: string,
  built: boolean,
  opts: ScanOptions = {},
): Promise<GateResult[]> {
  const root = (await stat(folder)).isDirectory() ? folder : null;
  if (!root) throw new Error(`${folder} isn't a folder.`);
  const [code, secrets, packages, instructions] = await Promise.all([
    codeGate(root, built),
    secretsGate(root, opts.signal),
    packageGates(root, opts),
    instructionsGate(root, built),
  ]);
  return [code, secrets, ...packages, instructions];
}

const MUST = /^Must (\d{1,3}):/;
/** The must-haves a test is for, by its name. */
export const mustsIn = (tests: readonly { name: string; ok: boolean }[]): number[] => [
  ...new Set(
    tests.flatMap(({ name, ok }) => (ok && MUST.test(name) ? [Number(MUST.exec(name)?.[1])] : [])),
  ),
];

/** Runs every test so far. Each must-have that should work by now needs a test that passes. */
export async function testsGate(
  folder: string,
  files: readonly string[],
  musts: readonly number[],
  signal?: AbortSignal,
): Promise<{ result: GateResult; run: TestRun }> {
  const run = await runTests(folder, files, signal);
  const shown = mustsIn(run.tests);
  const findings: GateFinding[] = [
    ...run.tests.flatMap(({ name, ok, problem }) =>
      ok
        ? []
        : [
            {
              level: "high" as const,
              title: `Failed: ${line(name, 200)}`,
              where: "test",
              detail: (problem ?? "").slice(0, 1500),
              rule: "test",
            },
          ],
    ),
    ...musts
      .filter((each) => !shown.includes(each))
      .map((each) => ({
        level: "high" as const,
        title: `Nothing passes for must-have ${String(each)}`,
        where: "test",
        detail: `It needs a passing test named "Must ${String(each)}: ...".`,
        rule: "no-test",
      })),
  ];
  const passed = run.tests.filter(({ ok }) => ok).length;
  return {
    run,
    result: gate(
      "tests",
      findings,
      `${String(passed)} of ${String(run.tests.length)} tests passed.`,
      run.problem,
    ),
  };
}

/** A gate that wasn't worth running, because an earlier one already stopped the change. */
export const notRun = (id: GateId, why: string): GateResult => gate(id, [], "", why);
export const reviewGate = (
  findings: GateFinding[],
  covered: string,
  problem: string | null = null,
) => gate("review", findings, covered, problem);
