import { TEMPLATES } from "@arch-desk/checks";
import { flowchart } from "@arch-desk/diagrams";
import { describe, expect, it } from "vitest";
import { CHOICES, drawnFrom, HINTS, suggested } from "./gap-help.ts";

const DESIGN = `# Alert triage

## Summary

It sorts alerts for the fraud team. It is hosted in our own cloud account in Sydney.

## Notes

- Staff sign in with company single sign-on.

| Part | Region |
| --- | --- |
| Store | The region is Sydney for this one |
`;

describe("suggesting an answer with no model", () => {
  it("quotes the sentence that says it, and the heading it's under", () => {
    expect(suggested("hosting", DESIGN, [])).toEqual({
      text: "It is hosted in our own cloud account in Sydney.",
      from: [{ quote: "It is hosted in our own cloud account in Sydney.", where: "Summary" }],
    });
  });

  it("only ever uses words that are in the documents", () => {
    const privacy = { name: "Privacy.md", text: "Account numbers are kept for seven years." };
    for (const section of Object.keys(CHOICES) as (keyof typeof CHOICES)[]) {
      for (const { quote } of suggested(section, DESIGN, [privacy])?.from ?? []) {
        expect(DESIGN + privacy.text).toContain(quote);
      }
    }
    expect(suggested("data", DESIGN, [privacy])?.from[0]?.where).toBe("Privacy.md");
  });

  it("says nothing when the documents don't", () => {
    expect(suggested("cost", DESIGN, [])).toBeNull();
    expect(suggested("summary", DESIGN, [])).toBeNull();
    // An amount is only a cost when the sentence says it's one.
    const said = (text: string) => suggested("cost", `# Claims\n\n## Summary\n\n${text}\n`, []);
    expect(said("The approval limit for each claim is A$1,000.")).toBeNull();
    expect(said("It takes about $90,000 a year to run.")).not.toBeNull();
  });
});

describe("asking what it costs", () => {
  it("asks who's paying in the template's own words, and says a guess is fine", () => {
    const labels = CHOICES.cost?.map((each) => each.label) ?? [];
    expect(labels).toEqual(["To build", "To run, each year", "Who's paying"]);
    const template = TEMPLATES.map((each) => JSON.stringify(each)).join("");
    for (const label of labels) expect(template).toContain(label);
    expect(HINTS.cost).toMatch(/rough guess is fine/);
  });
});

describe("drawing the systems", () => {
  const code = (text: string | undefined) => (text ?? "").replace(/```(mermaid)?/g, "").trim();

  it.each([
    ["a sentence", "Case system, card ledger and customer records"],
    ["a list", "- Case system: reads alerts\n- Card ledger\n- Customer records"],
    ["a table", "| System | Use |\n| --- | --- |\n| Case system | x |\n| Card ledger | y |"],
  ])("draws each one named in %s", (_, systems) => {
    const drawn = drawnFrom("Alert triage", systems);
    expect(drawn?.text).toContain('"Case system"');
    expect(drawn?.text).toContain('"Card ledger"');
    expect(drawn?.text).not.toContain('"System"');
    expect(flowchart(code(drawn?.text))).not.toBeNull();
  });

  it("can't be broken by a name, and draws nothing from plain words", () => {
    const drawn = drawnFrom('A "][ name', '- Case "] system');
    expect(flowchart(code(drawn?.text))).not.toBeNull();
    expect(drawnFrom("Alert triage", "It doesn't touch anything else.")).toBeNull();
    const sentences = "- This design is for a filing system.\n- The system holds customer details.";
    expect(drawnFrom("Alert triage", sentences)).toBeNull();
  });
});
