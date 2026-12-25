# 0053. Redraw pictures as text

**Status:** Superseded by [0086](../0086-solution-designs.md), 25 December 2026. Accepted in outline 23 December 2026. The details below are for the owner to review.

## Decision

People can send a picture of a diagram as PNG, JPEG or SVG, on its own or inside a Word file.

- **The original is kept** at full quality, sealed with the design's other files.
- **What shows on a page is our own copy:** a lighter PNG that the server makes. An uploaded SVG is never shown as it came, because it can carry code. The copy also drops what a photo can hold, such as where it was taken.
- **Desk redraws it only when asked.** Code can check words for passwords and personal details before the AI reads them, but it can't check a picture. So the page says that, and the person decides.
- **The drawing is Mermaid text** ([0052](0052-keep-one-source-for-each-design.md)). The person sees it with their picture and with a list of what Desk wasn't sure about. It goes in the design only when they say it matches, and they can change it first.
- **Anything else stays a picture** in the attached file.

The agent that redraws has no tools. Code turns down a drawing that can't be drawn, and the words in it go through the same checks as typed ones before they join the design.

## Rationale

- The AI reviewers, the search and the comparison all work on text. A picture is invisible to them.
- A redrawn arrow that points the wrong way would mislead a review, so a person checks each one.

## Implications

### What it doesn't do yet

- Pictures inside a PDF aren't pulled out. The page has a button to add one on its own.
- Old Windows drawings in a Word file (EMF and WMF) can't be opened. The page says to save them as PNG.
- It hasn't been tried with a real model. That waits for the paid tests.
