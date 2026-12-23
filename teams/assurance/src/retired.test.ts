import { describe, expect, it } from "vitest";
import { readAgent, RETIRED, retiredLock } from "./retired.ts";
import { ANALYSTS, theAnalysts } from "./team.ts";

describe("the agents a saved review names", () => {
  it("are readable after they're retired, exactly as they were released", () => {
    const lock = retiredLock();
    expect(Object.keys(lock).toSorted()).toEqual([...RETIRED].toSorted());
    for (const [name, versions] of Object.entries(lock)) {
      for (const [version, hash] of Object.entries(versions)) {
        const read = readAgent(name, version);
        expect(read?.agent.hash, `${name}@${version}`).toBe(hash);
        expect(read).toMatchObject({ retired: true });
        expect(read?.does).toBeTruthy();
        expect(read?.agent.system.length).toBeGreaterThan(50);
      }
    }
  });

  it("don't run again: none is in the team", () => {
    const running = theAnalysts().map((each) => each.name);
    expect(running).toEqual([...ANALYSTS]);
    for (const name of RETIRED) expect(running).not.toContain(name);
  });

  it("include the analysts, and nothing that was never released", () => {
    expect(readAgent("lead-analyst", "1.0.0")).toMatchObject({ retired: false });
    for (const [name, version] of [
      ["reviewer", "0.1.0"],
      ["lead-analyst", "9.9.9"],
      ["../lead-analyst", "1.0.0"],
      ["__proto__", "1.0.0"],
    ] as const) {
      expect(readAgent(name, version), `${name}@${version}`).toBeNull();
    }
  });
});
