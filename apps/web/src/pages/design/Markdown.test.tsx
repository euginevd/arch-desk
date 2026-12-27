import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

describe("someone else's Markdown", () => {
  it("shows HTML as words, and never follows a link or loads a picture", () => {
    const { container } = render(
      <Markdown
        text={`<script>alert(1)</script> <img src=x onerror=alert(1)> <!-- hidden note -->

[Sign it](javascript:alert(1)) and [the plan](https://example.org/plan) ![logo](https://example.org/p.png)`}
      />,
    );
    expect(container.querySelectorAll("a, img, script, iframe")).toHaveLength(0);
    expect(container).toHaveTextContent("<script>alert(1)</script>");
    expect(container).toHaveTextContent("<!-- hidden note -->");
    expect(container).toHaveTextContent("the plan (https://example.org/plan)");
    expect(container).toHaveTextContent("Picture, not loaded: logo (https://example.org/p.png)");
  });

  it("shows a heading as one, and a line break in a table as a new line", () => {
    const { container } = render(
      <Markdown
        text={
          "Before\n### What could go wrong\n| A | B |\n| --- | --- |\n| One<br>Two | <b>x</b> |"
        }
      />,
    );
    expect(screen.getByRole("heading", { name: "What could go wrong" })).toBeVisible();
    expect(container.querySelectorAll("td br")).toHaveLength(1);
    expect(container).not.toHaveTextContent("<br>");
    expect(container).toHaveTextContent("<b>x</b>");
  });

  it("draws lists, tables, quotes and code, and leaves a Mermaid diagram as code", () => {
    const { container } = render(
      <Markdown
        text={`Words with **bold**, *leaning* and \`code\`.
- One
  more of it
  - Inside

3. Three
4. Four

> Said before

---

| Data | Kept |
| --- | --- |
| Names | **Home** |

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

~~~
never closed`}
      />,
    );
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByText("leaning").tagName).toBe("EM");
    expect(screen.getByText("code").tagName).toBe("CODE");
    expect(container.querySelectorAll("ul > li")).toHaveLength(2);
    expect(container.querySelector("ol > li")).toHaveAttribute("value", "3");
    expect(screen.getByText("Said before").tagName).toBe("BLOCKQUOTE");
    expect(container.querySelector("hr")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Kept" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByText("Mermaid diagram, as code")).toBeInTheDocument();
    expect(screen.getByText(/A --> B/)).toBeInTheDocument();
    expect(screen.getByText("never closed")).toBeInTheDocument();
  });

  it("marks the words a finding quotes, whatever copying changed", () => {
    render(
      <Markdown
        text={"Something else entirely.\n\nIt sends the **customer’s** name\nto a model overseas."}
        quote="sends the customer's name to a model overseas"
      />,
    );
    expect(screen.getByText(/to a model overseas/)).toHaveClass("md-quoted");
    expect(screen.getByText("Something else entirely.")).not.toHaveClass("md-quoted");
  });

  it("stays quick on a design made to be slow", () => {
    const start = performance.now();
    render(
      <Markdown
        text={`${"[".repeat(20_000)}\n\n${"**a ".repeat(5_000)}\n\n${"| ".repeat(5_000)}`}
      />,
    );
    expect(performance.now() - start).toBeLessThan(3_000);
  });

  it("draws a diagram when asked, but shows its code when a finding quotes it", () => {
    const code = "```mermaid\nflowchart LR\n  A[Case system] --> B[AI model]\n```";
    const { rerender } = render(<Markdown text={code} drawn />);
    expect(
      screen.getByRole("img", { name: "Diagram. Case system to AI model" }),
    ).toBeInTheDocument();
    rerender(<Markdown text={code} drawn quote="A[Case system] --> B[AI model]" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Mermaid diagram, as code")).toBeInTheDocument();
    // One that's more than a flowchart is never half drawn.
    rerender(<Markdown text={"```mermaid\nsequenceDiagram\n  A->>B: Hello\n```"} drawn />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
