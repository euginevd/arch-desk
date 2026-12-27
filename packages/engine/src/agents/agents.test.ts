// Made-up agents in a temporary folder: loading them, upgrading one and putting it back, and
// the check that a released version never changes. Then the same check on the real agents.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AgentFilesError,
  AGENTS_FOLDER,
  checkReleases,
  forJob,
  mustForJob,
  loadAgent,
  loadTeam,
  releaseAgent,
  resolveAgent,
  checkPicks,
  withPicks,
} from "./index.ts";

const YAML = `name: tide-checker
version: 1.0.0
model: made-up-model
tools:
  - read_chart
reads:
  - summary
limits:
  steps: 5
  outputTokens: 1000
  totalTokens: 20000
  minutes: 2
`;
const FILES = {
  "PERSONA.md": "You check tides.\n",
  "agent.yaml": YAML,
  "CHANGELOG.md": "# Changelog\n\n## 1.0.0 (2026-12-01)\n\nFirst version.\n",
  "skills/read-a-chart/SKILL.md":
    "---\nname: read-a-chart\ndescription: Use it when there's a chart.\n---\n\nStart at the top.\n",
};

let team: string;
const at = (path: string) => join(team, "tide-checker", path);
const write = (path: string, text: string) => {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
};
const change = (path: string, from: string | RegExp, to: string) => {
  write(path, readFileSync(at(path), "utf8").replace(from, to));
};
beforeEach(() => {
  team = mkdtempSync(join(tmpdir(), "agents-"));
  for (const [path, text] of Object.entries(FILES)) write(path, text);
});
afterEach(() => {
  rmSync(team, { recursive: true });
});

const problems = (): string[] => {
  try {
    loadAgent(at(""));
    return [];
  } catch (error) {
    if (error instanceof AgentFilesError) return error.problems;
    throw error;
  }
};
const release = (level: "first" | "major" | "minor" | "patch", why = "A reason.") =>
  releaseAgent({ folder: team, name: "tide-checker", level, why, date: "2026-12-23" });

describe("loadAgent", () => {
  it("reads the persona, skills, settings and history", () => {
    const agent = loadAgent(at(""));
    expect(agent).toMatchObject({
      ref: "tide-checker@1.0.0",
      model: "made-up-model",
      tools: ["read_chart"],
      reads: ["summary"],
      limits: { steps: 5, outputTokens: 1000, totalTokens: 20000, minutes: 2 },
      skills: [{ name: "read-a-chart", description: "Use it when there's a chart." }],
      changelog: [{ version: "1.0.0", date: "2026-12-01", note: "First version." }],
    });
    expect(agent.system).toBe(
      "You check tides.\n\n# Skill: read-a-chart\n\nUse it when there's a chart.\n\nStart at the top.",
    );
  });

  it("gives the same hash with Windows line endings, and a new one when a word changes", () => {
    const { hash } = loadAgent(at(""));
    write("PERSONA.md", "You check tides.\r\n");
    expect(loadAgent(at("")).hash).toBe(hash);
    write("PERSONA.md", "You check the tides.\n");
    expect(loadAgent(at("")).hash).not.toBe(hash);
  });

  it.each<[string, () => void, string]>([
    [
      "no persona",
      () => {
        rmSync(at("PERSONA.md"));
      },
      "PERSONA.md is missing",
    ],
    [
      "an empty persona",
      () => {
        write("PERSONA.md", " \n");
      },
      "It's empty",
    ],
    [
      "a bad version",
      () => {
        change("agent.yaml", "1.0.0", "1.0");
      },
      "The version is wrong",
    ],
    [
      "an unknown setting",
      () => {
        change("agent.yaml", "reads:", "internet: true\nreads:");
      },
      "isn't known: internet",
    ],
    [
      "an unknown limit",
      () => {
        change("agent.yaml", "  steps", "  retries: 3\n  steps");
      },
      "isn't known: retries",
    ],
    [
      "no limit on steps",
      () => {
        change("agent.yaml", "  steps: 5\n", "");
      },
      "The limits.steps is missing",
    ],
    [
      "a setting given twice",
      () => {
        change("agent.yaml", "model:", "model: other\nmodel:");
      },
      "can't be read as YAML",
    ],
    [
      "an alias",
      () => {
        change("agent.yaml", "  - read_chart", "  - &a read_chart\n  - *a");
      },
      "can't be read as YAML",
    ],
    [
      "the engine's own tool",
      () => {
        change("agent.yaml", "read_chart", "submit");
      },
      "not submit",
    ],
    [
      "another agent's name",
      () => {
        change("agent.yaml", "tide-checker", "wave-checker");
      },
      "but the folder is tide-checker",
    ],
    [
      "no entry for the version",
      () => {
        change("agent.yaml", "1.0.0", "1.1.0");
      },
      "no entry for 1.1.0",
    ],
    [
      "an entry with no reason",
      () => {
        change("CHANGELOG.md", "First version.", "");
      },
      "doesn't say what changed",
    ],
    [
      "a skill with no description",
      () => {
        change("skills/read-a-chart/SKILL.md", /description.*\n/, "");
      },
      "The description is missing",
    ],
    [
      "a file that isn't part of it",
      () => {
        write("notes.txt", "x");
      },
      "isn't part of an agent",
    ],
    [
      "a file that's too big",
      () => {
        write("PERSONA.md", "x".repeat(70_000));
      },
      "too big",
    ],
  ])("refuses %s", (_, breakIt, message) => {
    breakIt();
    expect(problems().join("\n")).toContain(message);
  });

  it("never follows a link out of the folder", () => {
    writeFileSync(join(team, "secret.md"), "secret");
    rmSync(at("PERSONA.md"));
    symlinkSync(join(team, "secret.md"), at("PERSONA.md"));
    expect(problems().join("\n")).toContain("This is a link");
    symlinkSync(at(""), join(team, "linked"));
    expect(() => loadTeam(team)).toThrow("linked: This is a link");
  });

  it("gives every problem at once", () => {
    rmSync(at("PERSONA.md"));
    change("agent.yaml", "1.0.0", "one");
    expect(problems().length).toBeGreaterThan(1);
  });
});

describe("upgrading an agent and putting it back", () => {
  it("needs nothing but the agent's own files", () => {
    release("first");
    const before = resolveAgent(loadTeam(team), "tide-checker");

    write("PERSONA.md", "You check tides twice.\n");
    release("minor", "It missed $1 low tides.");
    const upgraded = loadTeam(team);
    const now = resolveAgent(upgraded, "tide-checker");
    expect(now.ref).toBe("tide-checker@1.1.0");
    expect(now.system).toContain("twice");
    expect(now.changelog).toEqual([
      { version: "1.1.0", date: "2026-12-23", note: "It missed $1 low tides." },
      { version: "1.0.0", date: "2026-12-01", note: "First version." },
    ]);

    // An organisation goes back by naming the version. It gets exactly what it had.
    expect(resolveAgent(upgraded, "tide-checker", "1.0.0")).toEqual(before);
    expect(checkReleases(team)).toEqual([]);
  });

  it("runs at the version the install picked, and refuses one that isn't there", () => {
    release("first");
    change("PERSONA.md", "tides", "low tides");
    release("minor");
    const all = loadTeam(team);
    expect(withPicks(all, "").agents.get("tide-checker")?.current.version).toBe("1.1.0");
    const back = withPicks(all, " tide-checker@1.0.0, someone-else@2.0.0 ");
    expect(resolveAgent(back, "tide-checker").ref).toBe("tide-checker@1.0.0");
    expect(() => withPicks(all, "tide-checker@3.0.0")).toThrow("no version 3.0.0");
    expect(() => withPicks(all, "tide-checker")).toThrow("isn't an agent and a version");
    expect(() => withPicks(all, "a@1.0.0,a@1.0.1")).toThrow("twice");
    expect(checkPicks(["tide-checker"], "tide-checker@1.0.0")).toEqual(["tide-checker@1.0.0"]);
    expect(() => checkPicks(["tide-checker"], "tide-cheker@1.0.0")).toThrow("called tide-cheker");
  });

  it("says which versions there are when one isn't there", () => {
    release("first");
    expect(() => resolveAgent(loadTeam(team), "tide-checker", "2.0.0")).toThrow(
      "tide-checker has no version 2.0.0. It has 1.0.0.",
    );
    expect(() => resolveAgent(loadTeam(team), "nobody")).toThrow("no agent called nobody");
  });

  it("refuses a release that's smaller than its change, empty or without a reason", () => {
    expect(() => release("minor")).toThrow("never released");
    release("first");
    expect(() => release("first")).toThrow("released already");
    expect(() => release("patch")).toThrow("Nothing changed");
    change("agent.yaml", "steps: 5", "steps: 6");
    expect(() => release("patch")).toThrow("needs a minor version");
    change("agent.yaml", "  - read_chart", "  - read_chart\n  - read_map");
    expect(() => release("minor")).toThrow("needs a major version: it has a new tool");
    expect(() => release("major", " ")).toThrow("Say what changed");
    expect(release("major").ref).toBe("tide-checker@2.0.0");
  });
});

describe("another job for the same agent", () => {
  const JOBS = `jobs:
  chart-the-moon:
    reads:
      - summary
      - moon
    limits:
      steps: 2
      outputTokens: 500
      totalTokens: 5000
      minutes: 1
`;
  const skill = (body = "Look up.") =>
    `---\nname: moon-phases\ndescription: Use it for the moon.\njob: chart-the-moon\n---\n\n${body}\n`;
  const addJob = () => {
    write("agent.yaml", `${readFileSync(at("agent.yaml"), "utf8")}${JOBS}`);
    write("skills/moon-phases/SKILL.md", skill());
  };

  it("leaves the main work exactly as it was, and gives the job its own parts and limits", () => {
    const before = loadAgent(at(""));
    addJob();
    const now = loadAgent(at(""));
    expect(now.system).toBe(before.system);
    expect(now.mainHash).toBe(before.mainHash);
    expect(now.hash).not.toBe(before.hash);
    expect(before.jobs).toEqual({});
    expect(forJob(before, "chart-the-moon")).toBeNull();
    expect(forJob(now, "constructor")).toBeNull();
    const moon = forJob(now, "chart-the-moon");
    expect(now.job).toBeUndefined();
    expect(() => mustForJob(before, "chart-the-moon")).toThrow("has no chart-the-moon job");
    expect(moon).toMatchObject({
      ref: now.ref,
      job: "chart-the-moon",
      tools: [],
      reads: ["summary", "moon"],
      limits: { steps: 2, minutes: 1 },
    });
    expect(moon?.system).toBe(
      `${before.system}\n\n# Skill: moon-phases\n\nUse it for the moon.\n\nLook up.`,
    );
  });

  it("lets a job use the agent's own tools by name, and no others", () => {
    addJob();
    change(
      "agent.yaml",
      "  chart-the-moon:\n",
      "  chart-the-moon:\n    tools:\n      - read_chart\n",
    );
    expect(forJob(loadAgent(at("")), "chart-the-moon")?.tools).toEqual(["read_chart"]);
    change("agent.yaml", "    tools:\n      - read_chart", "    tools:\n      - send_mail");
    expect(() => loadAgent(at(""))).toThrow("which isn't one of the agent's tools");
  });

  it("gives the main work a new mark when anything it runs on changes", () => {
    const marks = [loadAgent(at("")).mainHash];
    for (const [from, to] of [
      ["steps: 5", "steps: 6"],
      ["made-up-model", "another-model"],
      ["  - read_chart", "  - read_map"],
      ["  - summary", "  - systems"],
      ["model:", "thinking: high\nmodel:"],
    ] as const) {
      change("agent.yaml", from, to);
      marks.push(loadAgent(at("")).mainHash);
    }
    change("skills/read-a-chart/SKILL.md", "at the top", "at the bottom");
    marks.push(loadAgent(at("")).mainHash);
    expect(new Set(marks).size).toBe(marks.length);
  });

  it("refuses a skill for a job that isn't there, and a job with no skill", () => {
    write("skills/moon-phases/SKILL.md", skill());
    expect(problems()).toEqual([expect.stringContaining("no job called chart-the-moon")]);
    rmSync(at("skills/moon-phases"), { recursive: true });
    write("agent.yaml", `${YAML}${JOBS}`);
    expect(problems()).toEqual([expect.stringContaining("The job chart-the-moon has no skill")]);
  });

  it("needs a minor version for a new job, and a major one when a job reads more", () => {
    release("first");
    addJob();
    expect(() => release("patch")).toThrow("needs a minor version: its jobs changed");
    expect(release("minor").ref).toBe("tide-checker@1.1.0");
    write("skills/moon-phases/SKILL.md", skill("Look up, at night."));
    expect(release("patch").ref).toBe("tide-checker@1.1.1");
    change("agent.yaml", "      - moon", "      - moon\n      - stars");
    expect(() => release("minor")).toThrow("its chart-the-moon job reads more");
  });
});

describe("the check for a change with no new version", () => {
  it("catches an edited agent, an edited old version and a deleted one", () => {
    expect(checkReleases(team)).toEqual([
      "tide-checker@1.0.0 isn't released. Run npm run agent:release.",
    ]);
    release("first");
    expect(checkReleases(team)).toEqual([]);
    write("PERSONA.md", "You check tides twice.\n");
    expect(checkReleases(team)).toEqual([
      "tide-checker changed but its version is still 1.0.0. Run npm run agent:release.",
    ]);
    release("patch");
    write("versions/1.0.0/PERSONA.md", "You never checked tides.\n");
    expect(checkReleases(team)).toEqual([expect.stringContaining("isn't what was released")]);
    rmSync(at("versions/1.0.0"), { recursive: true });
    expect(checkReleases(team)).toEqual([expect.stringContaining("its copy is gone")]);
  });
});

it("has no real agent that changed without a new version", () => {
  expect(checkReleases(AGENTS_FOLDER)).toEqual([]);
});
