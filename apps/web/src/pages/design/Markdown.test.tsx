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
});
