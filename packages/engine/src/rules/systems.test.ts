// Loading the list of systems (docs/planners.md 2, step 1). Every system here is made up.
import { gapsIn } from "@arch-desk/schemas";
import { describe, expect, it } from "vitest";
import { loadRulesFrom, loadSystemsFrom, parseSystem, type RulesReader } from "../index.ts";

const PATH = "systems/tide.md";
const TIDE = `---
name: Tide tables
code: TID
company: Harbour Co
owner: Head of moorings
lifecycle: in use          # blueprint, being built, in use, being retired or retired
runs-on: Own servers
data-class: Internal
recovery-tier: 3
yearly-cost: $120,000
end-of-life: 2027-06-30
---

Says when each boat can leave.
`;
const problemsOf = (text: string, path = PATH) => {
  const parsed = parseSystem(path, text);
  return parsed.ok ? [] : parsed.problems;
};

/** A repo in memory. */
const repo = (files: Record<string, string>): RulesReader => ({
  list: (folder) => {
    const names = Object.keys(files)
      .filter((path) => path.startsWith(`${folder}/`))
      .map((path) => path.slice(folder.length + 1));
    return Promise.resolve(
      names.length ? names.map((name) => ({ name, type: "file" as const })) : "missing",
    );
  },
  read: (path) => Promise.resolve(files[path] ?? ""),
});

describe("one system file", () => {
  it("reads every line, and what the system does", () => {
    expect(parseSystem(PATH, TIDE)).toEqual({
      ok: true,
      system: {
        code: "TID",
        name: "Tide tables",
        company: "Harbour Co",
        owner: "Head of moorings",
        lifecycle: "in use",
        runsOn: "Own servers",
        dataClass: "Internal",
        recoveryTier: "3",
        yearlyCost: 120_000,
        endOfLife: "2027-06-30",
        ...{ planned: null, live: null, phaseOut: null, plan: null },
        about: "Says when each boat can leave.",
        design: null,
        path: PATH,
      },
    });
  });

  it("keeps a blank as a blank, and flags it as a gap", () => {
    const parsed = parseSystem(
      "systems/rope-store.md",
      "---\nname: Rope store\ncode:\nowner:\nyearly-cost:   # nobody knows yet\n---\n",
    );
    expect(parsed).toMatchObject({
      ok: true,
      system: { code: "rope-store", owner: null, yearlyCost: null, endOfLife: null, about: null },
    });
    if (!parsed.ok) throw new Error("It didn't load");
    expect(gapsIn(parsed.system)).toEqual(["owner", "yearlyCost", "endOfLife"]);
    expect(gapsIn({ ...parsed.system, lifecycle: "retired" })).toEqual([]);
    // Free is a figure. A blank isn't.
    expect(gapsIn({ ...parsed.system, yearlyCost: 0 })).not.toContain("yearlyCost");
  });

  it("says what's wrong instead of guessing at a figure or a date", () => {
    expect(problemsOf(TIDE.replace("$120,000", "about 3m"))).toEqual([
      `${PATH}: The yearly-cost "about 3m" isn't right. Give dollars a year, like 120000. Leave it blank if nobody knows.`,
    ]);
    expect(problemsOf(TIDE.replace("$120,000", "12,00"))[0]).toContain("yearly-cost");
    expect(problemsOf(TIDE.replace("2027-06-30", "mid 2027"))[0]).toContain("end-of-life");
    expect(problemsOf(TIDE.replace("in use ", "live "))[0]).toContain("Give one of: blueprint");
    expect(problemsOf(TIDE.replace("Tide tables", ""))[0]).toContain("The name is missing");
    expect(problemsOf("Tide tables")[0]).toContain("The top part is missing");
  });
});

describe("the list", () => {
  it("is empty with no systems/ folder, and nothing is wrong", async () => {
    expect(await loadSystemsFrom(repo({}))).toEqual({ systems: [], problems: [] });
  });

  it("is in code order, each code once, with the good files kept beside a bad one", async () => {
    const loaded = await loadSystemsFrom(
      repo({
        "systems/a.md": TIDE,
        "systems/b.md": TIDE.replace("TID", "ANC").replace("Tide tables", "Anchors"),
        "systems/c.md": TIDE.replace("TID", "tid"),
        "systems/d.md": "nothing",
        "systems/notes.txt": "x",
      }),
    );
    expect(loaded.systems.map((each) => each.code)).toEqual(["ANC", "TID"]);
    expect(loaded.problems).toHaveLength(3);
    expect(loaded.problems.join("\n")).toContain("already used by systems/a.md");
  });

  it("skips the folder's README, which isn't a system", async () => {
    const loaded = await loadSystemsFrom(
      repo({ "systems/README.md": "# Systems", "systems/a.md": TIDE }),
    );
    expect(loaded.systems.map((each) => each.code)).toEqual(["TID"]);
    expect(loaded.problems).toEqual([]);
  });

  it("never touches the rules: a bad system doesn't show up as a bad rule", async () => {
    const reader = repo({ "systems/d.md": "nothing", "standards/std-1.md": "nothing" });
    const { problems } = await loadRulesFrom(reader);
    expect(problems.every((each) => each.startsWith("standards/"))).toBe(true);
  });
});
