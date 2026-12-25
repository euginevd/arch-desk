// The security reviewer's second job, with a stand-in for its model: what code checks, how it
// works out a level, and that the design review it was scored on hasn't moved.
import {
  type Agent,
  ASI_IDS,
  type LanguageModel,
  MAESTRO_LAYERS,
  OWASP_AGENTIC,
} from "@arch-desk/engine";
import { type Finding, type Level, LEVELS, type Rule } from "@arch-desk/schemas";
import * as good from "@arch-desk/schemas/samples";
import { describe, expect, it } from "vitest";
import {
  architect,
  findingsToModel,
  gate,
  hasScore,
  modelThreats,
  reviewPart,
  type ReviewedDesign,
  scoreFor,
  SCORES,
  textFor,
  threatLevel,
  type ThreatModelAnswer,
  threatModeller,
  threatModelSchema,
  threatsIn,
} from "./index.ts";
import {
  type Answers,
  answering,
  givenIn,
  handedIn,
  nothingWrong,
  ruleIds,
  threatModelFor,
} from "./testing.ts";

const RULE: Rule = {
  id: "STD-901",
  name: "Data stays home",
  owner: "Head of data",
  type: "standard",
  strength: "must",
  text: "Customer data stays in the home region.",
  why: "The law keeps its hold on it.",
  passes: "The database runs in the home region.",
  fails: "Names go to a model overseas.",
  forProject: null,
  path: "standards/std-901.md",
};
const design: ReviewedDesign = good.design;
const finding: Finding = { ...good.finding, raisedBy: ["security-architect@1.1.0"] };
const agent = (() => {
  const found = threatModeller();
  if (!found) throw new Error("The security reviewer has no threat model job");
  return found;
})();
const model = (answers: Answers, over: { findings?: Finding[]; rules?: Rule[] } = {}) =>
  modelThreats({
    agent,
    design,
    rules: over.rules ?? [RULE],
    findings: over.findings ?? [finding],
    model: answering(answers),
  });

/** A whole answer, to break one part of at a time. */
const prompt = `<data-1 name="diagram">\n${good.design.parts.diagram.text}\n</data-1>
<data-1 name="data">\n${good.design.parts.data.text}\n</data-1>
<data-1 name="rules">\nSTD-901: Data stays home\n</data-1>
<data-1 name="findings">\n[{ "id": "F-01" }]\n</data-1>`;
const answer = () => threatModelFor(givenIn("", prompt));
const wrong = (change: (answer: ThreatModelAnswer) => void) => {
  const broken = structuredClone(answer());
  change(broken);
  const parsed = threatModelSchema({
    text: textFor("security-architect", design),
    rules: [RULE],
    findings: [finding],
  }).safeParse(broken);
  return parsed.error?.issues.map((issue) => issue.message).join("\n") ?? "Nothing.";
};
const first = <T>(items: T[]): T => {
  if (!items[0]) throw new Error("It's empty");
  return items[0];
};

describe("the design review it was scored on", () => {
  const { current, versions } = (() => {
    // 1.2.0 added the threat model and changed nothing else.
    const now = architect("security-architect", "1.2.0");
    return { current: now, versions: [architect("security-architect", "1.1.0")] };
  })();
  const scored = first(versions);

  it("has the same prompt, byte for byte, and the same limits", () => {
    expect(current.version).not.toBe(scored.version);
    expect(current.system).toBe(scored.system);
    expect(current.system).not.toMatch(/threat model/i);
    const { limits, model, reads, tools } = scored;
    expect(current).toMatchObject({ limits, model, reads, tools });
  });

  it("sends the model exactly the same call when it reviews a design", async () => {
    const calls = async (reviewer: Agent) => {
      const sent: unknown[] = [];
      const model = answering((given) => handedIn(nothingWrong, ruleIds(given))) as {
        doStream: (options: object) => unknown;
      };
      const heard = {
        ...model,
        doStream: (options: object) => {
          // What differs is this run's own: how it's stopped, and the marks round the data.
          const words = JSON.stringify({ ...options, abortSignal: undefined });
          sent.push(JSON.parse(words.replaceAll(/data-\w+/g, "data")));
          return model.doStream(options);
        },
      } as unknown as LanguageModel;
      const run = await reviewPart({
        ...{ agent: reviewer, name: "security-architect", design, rules: [RULE] },
        ...{ focus: "Where the data goes.", model: heard },
      });
      expect(run.ok).toBe(true);
      return sent;
    };
    const now = await calls(current);
    expect(now.length).toBeGreaterThan(0);
    expect(now).toEqual(await calls(scored));
  });

  it("keeps its score, and loses it the moment anything the review runs on changes", () => {
    expect(scoreFor(current, current.model)?.version).toBe("1.1.0");
    expect(hasScore(current, current.model)).toBe(true);
    expect(gate([current]).problems).toEqual([]);

    const changed: Agent = { ...current, mainHash: "0".repeat(64) };
    expect(scoreFor(changed, current.model)).toBeNull();
    expect(gate([changed]).problems).toEqual([expect.stringContaining("has no score")]);
    // A score of files nobody released counts for nothing.
    const forged = SCORES.map((each) => ({ ...each, hash: "0".repeat(64) }));
    expect(scoreFor(current, current.model, forged)).toBeNull();
    expect(scoreFor(current, "another-model")).toBeNull();
  });
});

describe("the threat model", () => {
  it("names each list in the skill exactly as the checked tables do", () => {
    for (const id of ASI_IDS) expect(agent.system).toContain(`${id} ${OWASP_AGENTIC[id]}`);
    for (const [layer, name] of Object.entries(MAESTRO_LAYERS)) {
      expect(agent.system).toContain(`${layer} ${name}`);
    }
    expect(agent.system.match(/ASI\d\d/g)?.sort()).toEqual([...ASI_IDS].sort());
  });

  it("works out the level from how likely it is and how bad it would be", () => {
    const grid = LEVELS.map((likelihood) =>
      LEVELS.map((impact) => threatLevel(likelihood, impact)),
    );
    expect(grid).toEqual([
      ["high", "high", "medium"],
      ["high", "medium", "low"],
      ["medium", "low", "low"],
    ] satisfies Level[][]);
  });

  it("numbers the threats from the highest level, and says where each one is in words", async () => {
    const run = await model(threatModelFor);
    if (!run.ok) throw new Error(run.problem);
    expect(run.agent).toBe(architect("security-architect").ref);
    expect(run.answer.threats.map(({ id, level, where }) => [id, level, where])).toEqual([
      ["T-01", "high", "The edge of the model; Summary step to Model"],
      ["T-02", "low", "Customer names"],
    ]);
    expect(first(threatsIn(run.answer))).toEqual({
      id: "T-01",
      title: "Text in a case changes what the model does",
      where: "The edge of the model; Summary step to Model",
      level: "high",
      howToTest: expect.stringContaining("made-up text") as string,
      owasp: "ASI01",
      maestro: 1,
    });
  });

  it("is handed only the diagram, the data, the rules and the findings", async () => {
    let seen = "";
    await model((given) => {
      seen = given.prompt;
      return threatModelFor(given);
    });
    for (const part of ["diagram", "data", "rules", "findings"]) {
      expect(seen).toContain(`name="${part}"`);
    }
    expect(seen).not.toContain(good.design.parts.summary.text);
    expect(seen).not.toContain("raisedBy");
  });

  it.each<[string, (answer: ThreatModelAnswer) => void, string]>([
    [
      "a quote that isn't in the design",
      (a) => {
        first(a.assets).quote = "Everything is encrypted with managed keys.";
      },
      "These words aren't in the diagram or the data.",
    ],
    [
      "a control the design never mentions",
      (a) => {
        first(a.threats).stops = [
          { control: "Encryption", quote: "Everything is encrypted with managed keys." },
        ];
      },
      "These words aren't in the diagram or the data.",
    ],
    [
      "words from a part it wasn't given",
      (a) => {
        first(a.threats).quote = good.design.parts.summary.text;
      },
      "These words aren't in the diagram or the data.",
    ],
    [
      "a rule that doesn't exist",
      (a) => {
        first(a.threats).rule = "STD-999";
      },
      "STD-999 isn't one of the rules you were given.",
    ],
    [
      "a place that isn't on its own lists",
      (a) => {
        first(a.threats).at = ["A1", "D9"];
      },
      "There's no such asset, boundary or flow: D9.",
    ],
    [
      "a boundary that isn't there",
      (a) => {
        first(a.flows).boundary = "B7";
      },
      "There's no boundary B7.",
    ],
    [
      "the same id twice",
      (a) => {
        a.assets.push(first(a.assets));
      },
      "A1 is used twice.",
    ],
    [
      "a finding that isn't there",
      (a) => {
        first(a.threats).findings = ["F-77"];
      },
      "There's no such finding: F-77.",
    ],
    [
      "a finding left out",
      (a) => {
        for (const each of a.threats) each.findings = [];
      },
      "Every finding goes in a threat. Missing: F-01.",
    ],
    [
      "a MAESTRO layer that doesn't exist",
      (a) => {
        first(a.threats).maestro = 8 as 7;
      },
      "MAESTRO has layers 1 to 7.",
    ],
    [
      "an OWASP id that doesn't exist",
      (a) => {
        first(a.threats).owasp = "ASI11" as "ASI10";
      },
      "Invalid option",
    ],
    [
      "a level of its own",
      (a) => {
        Object.assign(first(a.threats), { level: "low" });
      },
      "Unrecognized key",
    ],
  ])("refuses %s", (_, change, says) => {
    expect(wrong(() => undefined)).toBe("Nothing.");
    expect(wrong(change)).toContain(says);
  });

  it("gives no answer when the agent never gets it right", async () => {
    const run = await model((given) => ({ ...threatModelFor(given), assets: [] }));
    expect(run).toMatchObject({ ok: false, refusal: "bad-answer" });
  });

  it("covers its own open findings, and leaves fixed ones and other reviewers' alone", () => {
    const others: Finding = { ...good.finding, id: "F-02", raisedBy: ["domain-architect@1.3.0"] };
    const fixed: Finding = {
      ...finding,
      id: "F-03",
      status: "fixed",
      fixedAt: "2026-12-22T00:00:00Z",
    };
    expect(findingsToModel([finding, others, fixed]).map((each) => each.id)).toEqual(["F-01"]);
  });

  it("does what it says when no finding is open and no rule was given", async () => {
    const run = await model(threatModelFor, { findings: [], rules: [] });
    expect(run.ok && run.answer.threats[0]?.rule).toBeNull();
  });
});
