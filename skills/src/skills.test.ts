import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { intake, readDesignFile } from "@arch-desk/checks";
import { type Json, loadRulesFolder } from "@arch-desk/engine";
import {
  checkSavedReview,
  reviewDesign,
  type ReviewInput,
  type SavedReview,
} from "@arch-desk/architecture";
import { handedIn, nothingWrong, standInTeam } from "@arch-desk/architecture/testing";
import type { Rule } from "@arch-desk/schemas";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { outOfDate, plugins, TOOLS } from "../build.ts";
import { answerHook, decide } from "./guard.ts";
import {
  DESIGN,
  DESIGN_FIXED,
  handedOut,
  privateRepo,
  project,
  review,
  RULES_FOLDER,
  runIn,
  standIns,
  tempFolder,
} from "./testing.ts";

let RULES: Rule[];
/** Every folder a test makes goes in here, and so do the runs it never finishes. */
const temporary = tempFolder();
const usual = process.env.TMPDIR;
beforeAll(async () => {
  process.env.TMPDIR = temporary;
  RULES = (await loadRulesFolder(RULES_FOLDER)).rules;
});
afterAll(() => {
  if (usual === undefined) delete process.env.TMPDIR;
  else process.env.TMPDIR = usual;
  rmSync(temporary, { recursive: true, force: true });
});
const saved = (root: string, version = 1, folder = "docs/design-review") =>
  JSON.parse(
    readFileSync(join(root, folder, `version-${String(version)}/review.json`), "utf8"),
  ) as SavedReview;

/** The same design through the web app's own steps. */
async function inTheApp(text: string, earlier?: ReviewInput["earlier"], version = 1) {
  const found = intake([readDesignFile("design.md", new TextEncoder().encode(text))]);
  const { summary, diagram, data, systems } = found.parts;
  if (!summary || !diagram || !data || !systems) throw new Error("It isn't whole");
  const parts = { summary, diagram, data, systems };
  const design = { id: "D-1", name: "Case summaries", version, parts, text: found.text };
  const kept: Record<string, Json> = {};
  const outcome = await reviewDesign(
    { design, rules: RULES, earlier },
    {
      modelFor: standInTeam(RULES, standIns(RULES)),
      store: {
        load: () => Promise.resolve({ ...kept }),
        save: (step, result) => {
          kept[step] = result;
          return Promise.resolve();
        },
      },
    },
  );
  if (outcome.status !== "drafted") throw new Error(outcome.status);
  return { found, outcome };
}
/** Everything but the moment it happened. */
const still = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (key, each: unknown) =>
      ["draftedAt", "fixedAt"].includes(key) && each ? "then" : each,
    ),
  ) as unknown;

describe("the plugins", () => {
  it("are up to date with the agents and the code. If not, run npm run skills:build", async () => {
    expect(await outOfDate()).toEqual([]);
  });

  it("hold every agent, the rules for answering, and no way to call a model", async () => {
    const files = await plugins();
    for (const { folder, agents } of TOOLS) {
      const code = files.get(`skills/${folder}/arch-desk/bin/arch-desk.mjs`) ?? "";
      expect(code).not.toMatch(/streamText|api\.anthropic/);
      expect(files.has(`skills/${folder}/skills/connect/SKILL.md`)).toBe(true);
      expect(files.get(`skills/${folder}/skills/review-design/SKILL.md`)).not.toContain("{{");
      const count = [...files.keys()].filter((path) => path.startsWith(`skills/${folder}/agents/`));
      expect(count).toHaveLength(agents ? 5 : 0);
    }
  });
});

describe("connect", () => {
  it("takes a private GitHub repo, read with the person's own Git sign-in", async () => {
    const repo = privateRepo("https://github.com/acme/rules");
    const at = project(repo.env);
    const { code, said } = await at.run("connect", "acme/rules");
    expect(said).toContain("18 rules loaded from https://github.com/acme/rules, on main");
    expect(code).toBe(0);
    const config = readFileSync(join(at.root, "arch-desk.yaml"), "utf8");
    expect(config.split("\n").slice(1).join("\n")).toBe(
      `rules:\n  repo: https://github.com/acme/rules\n  branch: main\n  commit: ${repo.first}\n`,
    );

    // The next review uses the newest rules, and names them.
    writeFileSync(join(repo.work, "README.md"), "New");
    const second = repo.commit();
    expect((await review(at, ["docs/design.md"], standIns(RULES))).code).toBe(0);
    expect(saved(at.root).rules).toMatchObject({ commit: second, branch: "main", version: null });
    expect(readFileSync(join(at.root, "arch-desk.yaml"), "utf8")).toContain(second);
  });

  it("says so when the repo can't be opened, and saves nothing", async () => {
    const repo = privateRepo("https://github.com/acme/rules");
    const env = { ...repo.env, PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: "none" };
    rmSync(join(repo.work, "../rules.git"), { recursive: true });
    const at = project(env);
    const { code, said } = await at.run("connect", "acme/rules");
    expect(code).toBe(1);
    expect(said).toContain("can't be read");
    expect(existsSync(join(at.root, "arch-desk.yaml"))).toBe(false);
  });

  it("takes a folder", async () => {
    const at = project();
    const { code, said } = await at.run("connect", "./rules");
    expect(said).toContain("18 rules loaded from ./rules");
    expect(code).toBe(0);
    expect(readFileSync(join(at.root, "arch-desk.yaml"), "utf8")).toContain("folder: ./rules");
  });

  it("refuses rules with a problem, a password in the address, and anything that isn't a repo", async () => {
    const at = project();
    writeFileSync(join(at.root, "rules/standards/half.md"), "---\nid: STD-999\n---\n");
    expect((await at.run("connect", "./rules")).said).toContain("standards/half.md");
    for (const source of [
      "https://me:secret@github.com/acme/rules",
      "http://github.com/acme/rules",
      "ext::sh -c touch% /tmp/x",
      "--upload-pack=touch",
      "ssh://-oProxyCommand=x/y",
      "file:///etc",
    ]) {
      const { code, said } = await at.run("connect", "--", source);
      expect(code, source).toBe(1);
      expect(said).not.toContain("secret");
    }
    expect(existsSync(join(at.root, "arch-desk.yaml"))).toBe(false);
  });

  it("never follows a link in a rules repo", async () => {
    const repo = privateRepo("https://github.com/acme/rules");
    symlinkSync("/etc/passwd", join(repo.work, "standards/std-999.md"));
    repo.commit();
    const { code, said } = await project(repo.env).run("connect", "acme/rules");
    expect(code).toBe(1);
    expect(said).toContain("standards/std-999.md: This is a link");
  });
});

describe("a review", () => {
  it("doesn't start with no rules, and says how to connect some", async () => {
    const { code, said } = await project().run("start", "docs/design.md");
    expect(code).toBe(1);
    expect(said).toContain("the review can't start");
    expect(said).toContain("connect owner/repo");
    expect(said).toContain("euginevd/reef-architecture");
    expect(handedOut(said)).toEqual([]);
  });

  it("says what's missing before any agent starts", async () => {
    const at = project();
    await at.run("connect", "./rules");
    writeFileSync(join(at.root, "docs/half.md"), "# Half\n\n## Summary\n\nIt does a thing.\n");
    const { code, said } = await at.run("start", "docs/half.md");
    expect(code).toBe(1);
    expect(said).toContain("- Diagram:");
    expect(said).not.toContain("- Summary:");
    expect(handedOut(said)).toEqual([]);
  });

  it("gives the same checks, findings, levels and result as the web app", async () => {
    const at = project();
    await at.run("connect", "./rules");
    expect((await review(at, ["docs/design.md"], standIns(RULES))).said).toContain("Send back");
    const first = saved(at.root);
    const app = await inTheApp(DESIGN);
    expect(first.design.parts).toEqual(app.found.parts);
    expect(first.design.text).toBe(app.found.text);
    expect(still(first.findings)).toEqual(still(app.outcome.findings));
    expect(still(first.draft)).toEqual(still(app.outcome.draft));
    expect(first.findings.map((each) => each.level)).toEqual(["high", "medium"]);
    expect(checkSavedReview(first, RULES)).toMatchObject({ ok: true });

    // The next version starts from what the last one left open.
    writeFileSync(join(at.root, "docs/design.md"), DESIGN_FIXED);
    const clean = { ...standIns(RULES) };
    for (const name of ["domain", "security"]) clean[`${name}-architect`] = () => nothingWrong;
    await review(at, ["docs/design.md"], clean);
    const second = saved(at.root, 2);
    expect(second.earlier.findings).toEqual(first.findings);
    expect(second.findings.map((each) => each.status)).toEqual(["fixed", "open"]);
    expect(second.draft.result).toBe("approve-with-conditions");
  });

  it("hands each architect only its parts, and never another's answer", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const inputs: Record<string, string> = {};
    const answers = Object.fromEntries(
      Object.entries(standIns(RULES)).map(([name, answer]) => [
        name,
        (given: Parameters<typeof answer>[0], call: number) => {
          if (!given.part("task")) inputs[name] = given.prompt;
          return answer(given, call);
        },
      ]),
    );
    await review(at, ["docs/design.md"], answers);
    expect(Object.keys(inputs)).toHaveLength(4);
    expect(inputs["enterprise-architect"]).not.toContain("which is in the United States");
    expect(inputs["solution-architect"]).toContain("which is in the United States");
    for (const text of Object.values(inputs)) expect(text).not.toContain("Names go overseas");
  });

  it("refuses a wrong quote, an unknown rule and a level that's too low, then stops after two", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const good = standIns(RULES);
    const [first] = ((await good["domain-architect"]?.({} as never, 0)) as { findings: object[] })
      .findings;
    const wrong = { ...first, evidence: { kind: "quoted", quote: "These words are made up here" } };
    const bad = [wrong, { ...first, rule: "STD-404" }, { ...first, level: "low" }];
    const { code, said } = await review(at, ["docs/design.md"], {
      ...good,
      "domain-architect": () => ({ findings: bad, checked: "All", noProblems: false }),
    });
    expect(code).toBe(1);
    expect(said).toContain("The domain architect failed twice");
    expect(said).toContain("findings.0.evidence: These words aren't in what you were given");
    expect(said).toContain("findings.1.rule: STD-404 isn't one of the rules you were given");
    expect(said).toContain("findings.2.level: STD-901 is a must rule");
    expect(existsSync(join(at.root, "docs/design-review"))).toBe(false);

    // Once it's put right, the review carries on from there.
    const again = await at.run("retry", "--run", runIn(said));
    expect(handedOut(again.said).map((each) => each.step)).toContain("domain-architect");
  });

  it("gives one more try, with a new input that says what was wrong", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const started = await at.run("start", "docs/design.md");
    const [plan] = handedOut(started.said);
    const handIn = () =>
      at.run("hand-in", "--run", runIn(started.said), "--step", "plan", "--model", "m");
    const once = await handIn();
    expect(once.code).toBe(0);
    const [next] = handedOut(once.said);
    expect(next?.input).not.toBe(plan?.input);
    expect(readFileSync(next?.input ?? "", "utf8")).toContain("It came back with nothing");
    const twice = await handIn();
    expect(twice.code).toBe(1);
    expect(twice.said).toContain("The chief architect failed twice while planning the review");
  });

  it("takes four hand-ins at once", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const { said } = await at.run("start", "docs/design.md");
    const answers = standIns(RULES);
    const handIn = async ({ step, agent, answer }: ReturnType<typeof handedOut>[number]) => {
      const given = { system: "", prompt: "", part: () => "Plan" };
      writeFileSync(
        answer,
        JSON.stringify(
          handedIn(
            await answers[agent]?.(given, 0),
            RULES.map((rule) => rule.id),
          ),
        ),
      );
      return at.run("hand-in", "--run", runIn(said), "--step", step, "--model", "m");
    };
    const [plan] = handedOut(said);
    if (!plan) throw new Error("No plan");
    const four = handedOut((await handIn(plan)).said);
    expect(four).toHaveLength(4);
    await Promise.all(four.map(handIn));
    const now = await at.run("next", "--run", runIn(said));
    expect(handedOut(now.said).map((each) => each.step)).toEqual(["join"]);
  });

  it("refuses a design outside the project, or through a link", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const outside = tempFolder();
    writeFileSync(join(outside, "design.md"), DESIGN);
    symlinkSync(join(outside, "design.md"), join(at.root, "docs/linked.md"));
    symlinkSync(outside, join(at.root, "elsewhere"));
    for (const path of [join(outside, "design.md"), "../design.md"]) {
      expect((await at.run("start", path)).said).toContain("outside this project");
    }
    for (const path of ["docs/linked.md", "elsewhere/design.md", "elsewhere"]) {
      expect((await at.run("start", path)).said).toContain("goes through a link");
    }
  });

  it("won't save a review through a link", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const outside = tempFolder();
    symlinkSync(outside, join(at.root, "docs/design-review"));
    expect((await at.run("start", "docs/design.md")).code).toBe(1);
    expect(readdirSync(outside)).toEqual([]);
  });

  it("keeps a model's words from becoming links or pictures in the pages", async () => {
    const at = project();
    await at.run("connect", "./rules");
    await review(at, ["docs/design.md"], {
      ...standIns(RULES),
      "enterprise-architect": () => ({
        ...nothingWrong,
        tradeOffs: [
          { option: "![x](https://example.com/a)<img src=y>", chosen: true, why: "# No" },
        ],
      }),
    });
    const page = readFileSync(
      join(at.root, "docs/design-review/version-1/decision-record.md"),
      "utf8",
    );
    expect(page).toContain("Nothing here is approved");
    expect(page).toContain("!\\[x\\](https");
    expect(page).not.toMatch(/(?<!\\)\[x|(?<!\\)<img/);
  });

  it("only opens a run it started", async () => {
    const folder = tempFolder();
    mkdirSync(join(folder, "steps"));
    writeFileSync(join(folder, "run.json"), "{}");
    expect((await project().run("next", "--run", folder)).said).toContain("isn't a review");
  });
});

describe("the saved file", () => {
  it("shows when anything in it was changed", async () => {
    const at = project();
    await at.run("connect", "./rules");
    await review(at, ["docs/design.md"], standIns(RULES));
    const file = saved(at.root);
    const softer = structuredClone(file);
    softer.draft.result = "approve";
    expect(checkSavedReview(softer, RULES)).toMatchObject({
      ok: false,
      problems: [
        "The file was changed after it was saved.",
        "The findings or the draft don't match the architects' answers.",
      ],
    });
    expect(checkSavedReview(file, RULES.slice(1))).toMatchObject({ ok: false });
    expect(checkSavedReview({ ...file, status: "signed" }, null)).toMatchObject({ ok: false });

    // The next review won't build on it.
    writeFileSync(
      join(at.root, "docs/design-review/version-1/review.json"),
      JSON.stringify(softer),
    );
    expect((await at.run("start", "docs/design.md")).said).toContain("changed or damaged");
  });
});

describe("the guard", () => {
  it("keeps an architect to its own hand-out, and leaves everyone else alone", async () => {
    const at = project();
    await at.run("connect", "./rules");
    const { said } = await at.run("start", "docs/design.md");
    const [plan] = handedOut(said);
    if (!plan) throw new Error("No plan");
    const call = (tool_name: string, file_path: string, agent_type = "arch-desk:chief-architect") =>
      decide({ agent_type, tool_name, tool_input: { file_path } })?.allow;
    expect(call("Read", plan.input)).toBe(true);
    expect(call("Write", plan.answer)).toBe(true);
    expect(call("Write", plan.input)).toBe(false);
    expect(call("Read", join(runIn(said), "run.json"))).toBe(false);
    expect(call("Read", join(at.root, "docs/design.md"))).toBe(false);
    expect(call("Read", plan.input, "arch-desk:security-architect")).toBe(false);
    expect(call("Read", "/etc/passwd", "general-purpose")).toBeUndefined();
    expect(answerHook("not json")).toContain("deny");
  });
});

describe("the file a plugin ships", () => {
  it("runs a whole review by itself, on plain Node", async () => {
    const at = project();
    const bin = fileURLToPath(
      new URL("../claude-code/arch-desk/bin/arch-desk.mjs", import.meta.url),
    );
    const run = (...argv: string[]) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, [bin, ...argv], {
        cwd: at.root,
        encoding: "utf8",
      });
      return Promise.resolve({ code: status ?? 1, said: stdout.trimEnd() + stderr });
    };
    expect((await run("connect", "./rules")).code).toBe(0);
    const { said } = await review({ run }, ["docs/design.md"], standIns(RULES));
    expect(said).toContain("Drafted result: Send back");
    const file = saved(at.root);
    expect(file.madeWith.tool).toBe("Claude Code");
    expect(still(file.findings)).toEqual(still((await inTheApp(DESIGN)).outcome.findings));
  });
});
