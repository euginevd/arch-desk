// The method is versioned: a tool's words, an output or a fixed test can't change without a new
// method version. An agent's own files can't change without a new version of the agent, and an
// upgraded one needs its evals to pass.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkReleases, loadTeam, releaseAgent } from "@arch-desk/engine";
import { afterEach, describe, expect, it } from "vitest";
import { MAESTRO_LAYERS } from "../references/maestro.ts";
import { OWASP_AGENTIC } from "../references/owasp-agentic.ts";
import { runReview, type ReviewEvent } from "../reviewer.ts";
import { DESIGN_REVIEW, scriptedModel } from "../scripted-model.ts";
import { CATALOGUE } from "../test-catalogue.ts";
import { cardContent, cardOf, TEAM_FOLDER } from "./card.ts";
import { MAPPER_NOTE_CONTROLS } from "./compliance-mapper.card.ts";
import { REPO_NOTE } from "./design-reviewer.card.ts";
import { FIXER_NOTE } from "./fixer.card.ts";
import { cardAt, METHOD, METHOD_LOCK, RECORDED_EVALS, type AgentId } from "./index.ts";
import { checkLock, fingerprint, type Parts, testsSource, unscored } from "./lock-check.ts";
import { MAPPER_NOTE } from "./mapper.card.ts";
import { DATA_NOTE, REVIEWER_CODE } from "./reviewer.card.ts";
import { MODELLER_NOTE } from "./threat-modeller.card.ts";

const parts = (change: Partial<Parts> = {}): Parts => ({
  method: METHOD,
  code: METHOD.code,
  tests: { version: METHOD.tests.version, source: testsSource() },
  ...change,
});

describe("the method lock", () => {
  it("matches the method as it is now", () => {
    expect(checkLock(parts(), METHOD_LOCK)).toEqual([]);
  });

  it("refuses a tool description change without a new method version", () => {
    const edited = { ...REVIEWER_CODE, tools: { ...REVIEWER_CODE.tools, run_test: "Run a test." } };
    const code = METHOD.code.map((each) => (each.id === "reviewer" ? edited : each));
    expect(checkLock(parts({ code }), METHOD_LOCK)).toEqual([
      expect.stringContaining("the tools or output of reviewer changed"),
    ]);
    const bumped = parts({ code, method: { version: "0.8.0" } });
    expect(checkLock(bumped, METHOD_LOCK)).toEqual([expect.stringContaining("isn't locked yet")]);
  });

  it("refuses a fixed test change without a new tests version", () => {
    const source = testsSource().replace("CANARY-7731", "CANARY-0000");
    expect(
      checkLock(parts({ tests: { version: METHOD.tests.version, source } }), METHOD_LOCK),
    ).toContainEqual(expect.stringContaining("Bump TESTS_VERSION"));
  });
});

describe("the agents' own files", () => {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
  });
  /** A copy of the team's agents, with the reviewer's persona changed. */
  const edited = () => {
    const folder = mkdtempSync(join(tmpdir(), "assurance-"));
    folders.push(folder);
    cpSync(TEAM_FOLDER, folder, {
      recursive: true,
      filter: (from) => !/[/\\](src|node_modules|traces)$/.test(from),
    });
    const persona = join(folder, "reviewer", "PERSONA.md");
    writeFileSync(persona, `${readFileSync(persona, "utf8")}Be brief.\n`);
    return folder;
  };

  it("has every upgraded agent's evals passed", () => {
    const at = (card: { id: string }, version: string) =>
      cardAt(card.id as AgentId, { [card.id]: version });
    expect(unscored(METHOD.cards, RECORDED_EVALS, at)).toEqual([]);
  });

  it("refuses a prompt change without a new version, then asks for evals", () => {
    const folder = edited();
    expect(checkReleases(folder)).toEqual([
      expect.stringContaining("reviewer changed but its version is still"),
    ]);
    const release = (level: "minor" | "patch") =>
      releaseAgent({ folder, name: "reviewer", level, why: "Shorter notes.", date: "2026-12-23" });
    const { ref } = release("minor");
    expect(checkReleases(folder)).toEqual([]);

    const card = (version?: string) => cardOf(REVIEWER_CODE, version, loadTeam(folder));
    const check = (evals = {}) => unscored([card()], evals, (_, version) => card(version));
    expect(check()).toEqual([expect.stringContaining("its evals haven't passed")]);
    const run = { model: "m", ranAt: "", total: 4, cases: [] };
    const print = fingerprint(cardContent(card()));
    expect(check({ [ref]: { ...run, passed: 3, fingerprint: print } })).toHaveLength(1);
    expect(check({ [ref]: { ...run, passed: 4, fingerprint: "old" } })).toHaveLength(1);
    const passed = { [ref]: { ...run, passed: 4, fingerprint: print } };
    expect(check(passed)).toEqual([]);

    // A patch stands on the version it patches, so it can't be a way round the evals.
    const log = join(folder, "reviewer", "PERSONA.md");
    writeFileSync(log, readFileSync(log, "utf8").replace("Be brief.", "Keep it brief."));
    release("patch");
    expect(check()).toHaveLength(1);
    expect(check(passed)).toEqual([]);
  });

  it("keeps each persona's lists and notes the same as the code's", () => {
    const threats = cardAt("threat-modeller").prompt;
    for (const [n, name] of Object.entries(MAESTRO_LAYERS))
      expect(threats).toContain(`${n} ${name}`);
    for (const [id, title] of Object.entries(OWASP_AGENTIC))
      expect(threats).toContain(`${id} ${title}`);
    for (const { id, title } of CATALOGUE) expect(threats).toContain(`${id} (${title})`);
    const notes: Record<AgentId, string> = {
      mapper: MAPPER_NOTE,
      "threat-modeller": MODELLER_NOTE,
      reviewer: DATA_NOTE,
      fixer: FIXER_NOTE,
      "compliance-mapper": MAPPER_NOTE_CONTROLS,
      "design-reviewer": REPO_NOTE,
    };
    for (const card of METHOD.cards) expect(card.prompt).toContain(notes[card.id as AgentId]);
  });
});

describe("an agent's own tools and limits, in a review", () => {
  const repo = {
    fullName: "example/health-assist",
    ref: "main",
    commit: "0123456789abcdef0123456789abcdef01234567",
    files: ["README.md"],
    readme: "# Health Assist",
  };
  const review = async (change: Partial<ReturnType<typeof cardAt>>, tokensPerStep = 1000) => {
    const model = scriptedModel(DESIGN_REVIEW, { tokensPerStep });
    const events: ReviewEvent[] = [];
    const outcome = await runReview({
      card: { ...cardAt("design-reviewer"), ...change },
      target: null,
      repo,
      model,
      modelId: "scripted",
      onEvent: (event) => Promise.resolve(void events.push(event)),
    });
    return { outcome, model, events };
  };

  it("lends only the tools its file names", async () => {
    const { model, events } = await review({ tools: { publish_decision: "Decide." } });
    expect(model.calls[0]?.tools?.map((each) => each.name)).toEqual(["publish_decision"]);
    expect(events.some((e) => e.kind === "step" && e.step.sub === "scope")).toBe(false);
  });

  it("stops at its own token limit, inside the review's budget", async () => {
    const { limits } = cardAt("design-reviewer");
    const { outcome } = await review({ limits: { ...limits, maxTokens: 500 } });
    expect(outcome).toMatchObject({
      status: "stopped",
      reason: "The design-reviewer used its 500 tokens.",
    });
  });

  it("fails a review that asks for a version that isn't there", async () => {
    const outcome = await runReview({
      versions: { mapper: "9.9.9" },
      target: null,
      repo,
      model: scriptedModel(DESIGN_REVIEW),
      modelId: "scripted",
      onEvent: () => Promise.resolve(),
    });
    expect(outcome).toMatchObject({
      status: "failed",
      reason: expect.stringContaining("mapper has no version 9.9.9.") as string,
    });
  });
});
