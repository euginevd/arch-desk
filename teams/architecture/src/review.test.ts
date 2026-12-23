// The whole workflow, from the plan to the draft, with stand-ins for the models.
import type { Json, StepStore } from "@arch-desk/engine";
import {
  type Design,
  type Finding,
  FindingSchema,
  type NewFinding,
  type Rule,
  type Task,
  TaskSchema,
} from "@arch-desk/schemas";
import * as good from "@arch-desk/schemas/samples";
import { describe, expect, it } from "vitest";
import {
  type HandIn,
  handInSchema,
  toAnswer,
  architect,
  ARCHITECTS,
  READS,
  reviewDesign,
  type ReviewInput,
} from "./index.ts";
import { type Answers, found, handedIn, joinByRule, planFor, standInTeam } from "./testing.ts";

const rule = (id: string, over: Partial<Rule> = {}): Rule => ({
  id,
  name: `Rule ${id}`,
  owner: "Head of data",
  type: "standard",
  strength: "must",
  text: "What it asks for.",
  why: "A reason.",
  passes: "It does.",
  fails: "It doesn't.",
  forProject: null,
  path: `standards/${id}.md`,
  ...over,
});
const RULES = [
  rule("STD-901"),
  rule("STD-907", { strength: "should" }),
  rule("PRI-901", { type: "principle", strength: "should" }),
  rule("PAT-901", { type: "pattern" }),
];
const part = (heading: string, text: string) => ({ heading, text });
const parts: Design["parts"] = {
  summary: part("Summary", "Staff read a short summary of each case."),
  diagram: part("Diagram", "The case service sends names to a model in the United States."),
  data: part("Data", "Customer names are sent to a model in the United States."),
  systems: part("Systems", "The case service, and one database that is never restored."),
};
const design = {
  id: "D-0001",
  name: "Case summaries",
  version: 1,
  parts,
  text: Object.values(parts)
    .map((each) => `## ${each.heading}\n\n${each.text}`)
    .join("\n\n"),
};
const problem = (over: Partial<NewFinding> = {}): NewFinding => ({
  title: "Names leave the country",
  rule: "STD-901",
  where: "Data",
  evidence: { kind: "quoted", quote: "Customer names are sent to a model in the United States." },
  level: "high",
  why: "The model is overseas.",
  fix: "Use a model at home.",
  ...over,
});
const untested = problem({
  title: "No restore test",
  rule: "STD-907",
  level: "medium",
  evidence: { kind: "quoted", quote: "one database that is never restored" },
});

function memory(saved: Record<string, Json> = {}): StepStore & { saved: Record<string, Json> } {
  return {
    saved,
    load: () => Promise.resolve({ ...saved }),
    save: (step, result) => {
      saved[step] = result;
      return Promise.resolve();
    },
  };
}
const run = async (
  over: Record<string, Answers> = {},
  input: Partial<ReviewInput> = {},
  more: { store?: StepStore; tasks?: Task[]; onProgress?: (now: { tasks: Task[] }) => void } = {},
) =>
  reviewDesign(
    { design, rules: RULES, ...input },
    { store: memory(), modelFor: standInTeam(RULES, over), ...more },
  );
const drafted = async (...args: Parameters<typeof run>) => {
  const outcome = await run(...args);
  if (outcome.status !== "drafted") throw new Error(JSON.stringify(outcome));
  return outcome;
};

describe("from intake to a draft", () => {
  it("merges the same problem, keeps both reasons and quotes the design", async () => {
    const out = await drafted({
      "security-architect": () =>
        found(
          problem({
            evidence: { kind: "quoted", quote: "sends names to a model in the United States" },
          }),
        ),
      "domain-architect": () => found(problem({ why: "The law says so." })),
      "solution-architect": () => ({
        ...found(untested),
        tradeOffs: [{ option: "A model overseas", chosen: true, why: "It was first." }],
      }),
    });
    expect(out.findings.map((each) => [each.id, each.rule, each.level])).toEqual([
      ["F-01", "STD-901", "high"],
      ["F-02", "STD-907", "medium"],
    ]);
    expect(out.findings[0]?.raisedBy).toEqual([
      architect("domain-architect").ref,
      architect("security-architect").ref,
    ]);
    expect(out.findings[0]?.reasons.map((each) => each.why)).toEqual([
      "The law says so.",
      "The model is overseas.",
    ]);
    for (const finding of out.findings) FindingSchema.parse(finding);
    expect(out.draft).toMatchObject({
      result: "send-back",
      draftedBy: architect("chief-architect").ref,
      tradeOffs: [{ option: "A model overseas" }],
      conditions: [{ text: "F-02: Use a model at home.", owner: "Head of technology" }],
    });
    expect(out.tasks.map((task) => [task.step, task.status, task.attempts])).toEqual(
      ["plan", ...ARCHITECTS, "join"].map((step) => [step, "done", 1]),
    );
    for (const task of out.tasks) TaskSchema.parse(task);
    expect(out.briefs.map((brief) => brief.parts)).toEqual([
      ["summary", "systems"],
      ["data", "systems"],
      ["whole"],
      ["diagram", "data"],
    ]);
  });

  it("lists disagreements first, and the higher level stands", async () => {
    const out = await drafted({
      "domain-architect": () => found({ ...untested, level: "low" }),
      "solution-architect": () => found(untested),
      "enterprise-architect": () => found({ ...untested, rule: "PRI-901", title: "Another one" }),
      "chief-architect": (given) =>
        given.part("task").startsWith("Plan")
          ? planFor(RULES)
          : {
              ...joinByRule(given),
              disagreements: [
                { findings: ["enterprise-architect/1"], text: "Security says this is fine." },
              ],
            },
    });
    expect(out.draft.openPoints).toEqual([
      {
        kind: "disagreement",
        findingId: "F-02",
        text: "The domain architect says low and the solution architect says medium. It stays medium until you decide.",
      },
      { kind: "disagreement", findingId: "F-01", text: "Security says this is fine." },
      { kind: "open-finding", findingId: "F-01", text: "Another one" },
      { kind: "open-finding", findingId: "F-02", text: "No restore test" },
    ]);
    expect(out.draft.result).toBe("approve-with-conditions");
  });

  it("approves a design with nothing wrong, and says so in the draft only", async () => {
    const { draft, findings } = await drafted();
    expect(findings).toEqual([]);
    expect(draft).toMatchObject({ result: "approve", conditions: [], openPoints: [] });
  });

  it("marks a finding of the last version fixed, and keeps the id of one that's still there", async () => {
    const was = (id: string, over: Partial<Finding>): Finding => ({ ...good.finding, id, ...over });
    const out = await drafted(
      { "solution-architect": () => found(untested) },
      {
        earlier: {
          findings: [was("F-03", { rule: "STD-901" }), was("F-04", { rule: "STD-907" })],
          decisions: ["DR-0001: sent back."],
        },
      },
    );
    expect(out.findings.map((each) => [each.id, each.status])).toEqual([
      ["F-03", "fixed"],
      ["F-04", "open"],
    ]);
    expect(out.draft.result).toBe("approve-with-conditions");
  });

  it("keeps a finding open when nobody raised it and the design doesn't show the change", async () => {
    const out = await drafted(
      {
        "chief-architect": (given) =>
          given.part("task").startsWith("Plan")
            ? planFor(RULES)
            : {
                ...joinByRule(given),
                earlier: [{ id: "F-01", now: "still-there", sameAs: null, why: "No change." }],
              },
      },
      { earlier: { findings: [good.finding], decisions: [] } },
    );
    expect(out.findings).toMatchObject([{ id: "F-01", status: "open", why: "No change." }]);
    expect(out.draft.result).toBe("send-back");
  });
});

describe("when an agent fails", () => {
  it("tries once more, then stops with no draft and says what's missing", async () => {
    let calls = 0;
    const store = memory();
    const out = await run(
      {
        "security-architect": () => {
          calls++;
          throw new Error("The model is down.");
        },
      },
      {},
      { store },
    );
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(out).not.toHaveProperty("draft");
    expect(out).toMatchObject({
      status: "stopped",
      gaps: [expect.stringMatching(/^The security architect failed twice\. .*The model is down\./)],
    });
    // The other three are kept, and the chief never got to write.
    expect(Object.keys(store.saved).sort()).toEqual([
      "domain-architect",
      "enterprise-architect",
      "plan",
      "solution-architect",
    ]);
    if (out.status !== "stopped") return;
    expect(out.tasks.find((task) => task.step === "security-architect")).toMatchObject({
      status: "failed",
      attempts: 2,
    });

    // Once it's fixed, only the failed step and the join run.
    const ran: string[] = [];
    const again = await reviewDesign(
      { design, rules: RULES },
      {
        store,
        tasks: out.tasks,
        modelFor: (agent) => {
          ran.push(agent.name);
          return standInTeam(RULES)(agent);
        },
      },
    );
    expect(again.status).toBe("drafted");
    expect(ran).toEqual(["security-architect", "chief-architect"]);
  });

  it("counts coming back with no verdict on a rule as a failure", async () => {
    const out = await run({
      "domain-architect": () => ({ rules: [], findings: [], tradeOffs: [] }),
    });
    expect(out).toMatchObject({ status: "stopped", gaps: [expect.stringContaining("domain")] });
  });
});

describe("what code checks", () => {
  const ids = RULES.map((rule) => rule.id);
  const handIn = (over: Partial<HandIn>, ...findings: NewFinding[]) =>
    handInSchema({ rules: RULES, text: parts.data.text }).safeParse({
      ...(handedIn(found(...findings), ids) as HandIn),
      ...over,
    });

  it("wants a verdict on every rule, and a finding only for a broken one", () => {
    const all = (verdict: "met" | "broken" | "not-said") =>
      ids.map((rule) => ({ rule, words: "Nothing.", verdict }));
    expect(handIn({ rules: all("met").slice(1) }).error?.issues[0]?.message).toContain("Missing");
    expect(handIn({ rules: all("broken") }).error?.issues[0]?.message).toContain(
      "write its finding",
    );
    expect(handIn({ rules: all("not-said") }, problem()).error?.issues[0]?.message).toContain(
      "didn't mark",
    );
  });

  it("leaves out a finding its own architect argued away, and says so", () => {
    const handed = handedIn(found(problem()), ids) as HandIn;
    const answer = toAnswer({
      ...handed,
      findings: handed.findings.map((each) => ({ ...each, stands: false })),
    });
    expect(answer).toMatchObject({ findings: [], noProblems: true });
    expect(answer.checked).toContain("let go");
    expect(toAnswer(handed).findings).toEqual([problem()]);
  });

  const refuse = (finding: NewFinding) => handIn({}, finding).error?.issues[0]?.message;

  it("refuses a rule it wasn't given, words that aren't there and a lowered level", () => {
    expect(refuse(problem())).toBeUndefined();
    expect(refuse(problem({ rule: "STD-999" }))).toContain("isn't one of the rules");
    expect(
      refuse(problem({ evidence: { kind: "quoted", quote: "Names go to the moon." } })),
    ).toContain("aren't in what you were given");
    expect(refuse(problem({ level: "low" }))).toContain("must rule");
  });

  it("lets an agent fix its answer, without spending its second try", async () => {
    const out = await drafted({
      "domain-architect": (_, call) => found(problem(call === 1 ? { rule: "STD-999" } : {})),
    });
    expect(out.findings).toHaveLength(1);
    expect(out.tasks.find((task) => task.step === "domain-architect")?.attempts).toBe(1);
  });

  it("gives a rule the chief left out to whoever usually checks it", async () => {
    const { briefs } = await drafted({
      "chief-architect": (given) =>
        given.part("task").startsWith("Plan")
          ? {
              architects: ARCHITECTS.map((agent) => ({ agent, rules: [], focus: "Everything." })),
            }
          : joinByRule(given),
    });
    expect(briefs.map((brief) => brief.rules)).toEqual([
      ["PRI-901"],
      ["STD-901", "STD-907"],
      ["PAT-901"],
      [],
    ]);
  });

  it("gives the domain architect every standard, even one the chief gave to someone else", async () => {
    const { briefs } = await drafted({
      "chief-architect": (given) =>
        given.part("task").startsWith("Plan")
          ? {
              architects: ARCHITECTS.map((agent) => ({
                agent,
                rules: agent === "security-architect" ? ["STD-901"] : [],
                focus: "Everything.",
              })),
            }
          : joinByRule(given),
    });
    expect(briefs.map((brief) => brief.rules).slice(1)).toEqual([
      ["STD-901", "STD-907"],
      ["PAT-901"],
      ["STD-901"],
    ]);
  });

  it("refuses a draft that drops a finding or invents one", async () => {
    for (const groups of [[], [{ findings: ["security-architect/9"] }]]) {
      const out = await run({
        "domain-architect": () => found(problem()),
        "chief-architect": (given) =>
          given.part("task").startsWith("Plan") ? planFor(RULES) : { ...joinByRule(given), groups },
      });
      expect(out).toMatchObject({
        status: "stopped",
        gaps: [expect.stringContaining("while writing the draft")],
      });
    }
  });
});

describe("what each agent is handed", () => {
  it("is only its own part, its own rules and none of the others' answers", async () => {
    const seen: Record<string, string> = {};
    const look =
      (name: string): Answers =>
      (given) => {
        seen[name] = given.prompt;
        return found(
          problem({
            title: `Said by ${name}`,
            evidence: { kind: "worked-out", reasoning: "It adds up." },
          }),
        );
      };
    await drafted(Object.fromEntries(ARCHITECTS.map((name) => [name, look(name)])));
    for (const name of ARCHITECTS) {
      expect(seen[name]).not.toContain("Said by");
      for (const each of ["summary", "diagram", "data", "systems"] as const) {
        const reads = READS[name];
        const has = seen[name]?.includes(parts[each].text);
        expect(has, `${name}, ${each}`).toBe(reads === "whole" || reads.includes(each));
      }
    }
  });

  it("gives none of them a tool, the internet or a way to sign", () => {
    for (const name of [...ARCHITECTS, "chief-architect"] as const) {
      expect(architect(name).tools).toEqual([]);
    }
  });
});
