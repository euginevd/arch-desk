import { describe, expect, it } from "vitest";
import { designSections, keyFacts, searchDesign, searchTerms } from "./index.ts";
import { templateById, templateText } from "./templates.ts";

const DESIGN = `# Solution design: AML alert agents

|  |  |
| --- | --- |
| Version | 0.3 |
| Business owner | Head of financial crime |
| Technical owner | Not known yet |

## Summary

Agents gather the **evidence** for each alert, and an analyst's decision is final.

## Data

| What it is | How sensitive | Where it's kept |
| --- | --- | --- |
| Alerts | Restricted | Sydney |
| Draft reports | restricted | Sydney |
| Logs \\| traces | Internal | Sydney |

|  |  |
| --- | --- |
| Anything stored or read overseas | Yes, support staff in Manila can read logs |

## Systems

| Name | What it does here |
| --- | --- |
| Case system | Sends the alert |
| | |
| AI model | Writes the draft |

\`\`\`
| Name | Not a real one |
| --- | --- |
| Password vault | It's only an example |
\`\`\`

## Hosting

|  |  |
| --- | --- |
| Where it runs, and in which region | The bank's own cloud account, Sydney |
`;

describe("the key facts", () => {
  it("come from the design's own tables, in its own words", () => {
    expect(keyFacts(DESIGN)).toEqual({
      owner: "Head of financial crime",
      technicalOwner: null,
      hosting: "The bank's own cloud account, Sydney",
      overseas: { says: "Yes, support staff in Manila can read logs", answer: "yes" },
      sensitivity: ["Restricted", "Internal"],
      systems: ["Case system", "AI model"],
    });
  });

  it("take no only from a plain no, and nothing from an empty or unknown answer", () => {
    const says = (answer: string) =>
      keyFacts(`## Data\n\n| | |\n|---|---|\n| Anything stored or read overseas | ${answer} |`)
        .overseas?.answer ?? null;
    expect(["No", "None. It all stays in Sydney", "Nothing is"].map(says)).toEqual([
      "no",
      "no",
      "no",
    ]);
    expect(["Backups in Dublin", "Northern Ireland"].map(says)).toEqual(["yes", "yes"]);
    expect(["", "Not known yet", "TBC", "-"].map(says)).toEqual([null, null, null, null]);
  });

  it("are all unsaid in a design with no tables", () => {
    expect(keyFacts("## Data\n\nIt's all kept in Sydney.")).toEqual({
      owner: null,
      technicalOwner: null,
      hosting: null,
      overseas: null,
      sensitivity: [],
      systems: [],
    });
  });
});

describe("searching a design", () => {
  const sections = designSections(DESIGN, {});
  const find = (query: string, need: "all" | "any" = "all") =>
    searchDesign(searchTerms(query), { name: "AML alert agents", sections }, need);

  it("finds words however they end, and shows the words around them without the marks", () => {
    const [first] = find("gathering evidence")?.hits ?? [];
    expect(first?.heading).toBe("Summary");
    expect(first?.snippet).toBe(
      "Agents gather the evidence for each alert, and an analyst's decision is final.",
    );
    expect(find("analyst’s final")?.hits[0]?.heading).toBe("Summary");
  });

  it("needs every word, somewhere in it, unless it's told one will do", () => {
    expect(find("Manila hosting")).not.toBeNull();
    expect(find("Manila zebra")).toBeNull();
    expect(find("Manila zebra", "any")).not.toBeNull();
    expect(find("zebra", "any")).toBeNull();
  });

  it("keeps quoted words together, and doesn't look inside a word", () => {
    expect(find('"case system"')).not.toBeNull();
    expect(find('"system case"')).toBeNull();
    expect(find("lert")).toBeNull();
  });

  it("leaves out the words in every question", () => {
    expect(find("which designs do have Manila in them?")?.hits[0]?.heading).toBe("Data");
    expect(searchTerms("the").terms).toHaveLength(1);
    expect(searchTerms("?!").terms).toHaveLength(0);
    expect(find("?!")).toBeNull();
  });

  it("takes what's typed as words, never as a pattern", () => {
    expect(find('".*"')).toBeNull();
    expect(find('"(a+)+$"')).toBeNull();
  });

  it("cuts a long section to the part that matters", () => {
    const long = designSections(
      `## Notes\n\n${"word ".repeat(2000)}zebra ${"word ".repeat(2000)}`,
      {},
    );
    const hit = searchDesign(searchTerms("zebra"), { name: "", sections: long }, "all")?.hits[0];
    expect(hit?.snippet).toMatch(/^…word .*zebra word.*…$/);
    expect(hit?.snippet.length).toBeLessThan(200);
  });
});

describe("the solution design template", () => {
  const solution = templateById("solution-design");
  const blank = solution ? templateText(solution) : "";

  it("asks for every key fact in words the reader knows", () => {
    const filled = blank
      .replace(/^\| ([^|]+) \|\s*\|$/gm, "| $1 | Answer to $1 |")
      .replace(/^\|( +\|){3,}$/gm, (row) => row.replace(/ +\|/g, " Filled in |"));
    const facts = keyFacts(filled);
    expect(facts.owner).toBe("Answer to Business owner");
    expect(facts.technicalOwner).toBe("Answer to Technical owner");
    expect(facts.hosting).toContain("Where it runs");
    expect(facts.overseas?.says).toContain("overseas");
    expect(facts.sensitivity).toEqual(["Filled in"]);
    expect(facts.systems).toEqual(["Filled in"]);
  });

  it("states nothing while it's blank", () => {
    expect(keyFacts(blank)).toEqual({
      ...{ owner: null, technicalOwner: null, hosting: null, overseas: null },
      ...{ sensitivity: [], systems: [] },
    });
  });
});
