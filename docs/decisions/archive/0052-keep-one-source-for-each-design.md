# 0052. Keep one source for each design

**Status:** Superseded by [0086](../0086-solution-designs.md), 25 December 2026. Accepted 23 December 2026.

## Decision

A design is Markdown in sections, and everything else is made from it.

- **Key facts:** the owner, where it runs, how sensitive its data is, whether anything goes overseas, and the systems it connects to. They're read from the design's own tables each time, and never saved separately. If the design doesn't say, the fact is missing, not guessed.
- **Diagrams:** kept as Mermaid flowcharts, in the text. The app draws them on the page. It can also turn them into pictures and say in words what changed between two versions, though no page or download uses either yet.
- **Downloads:** PDF and Word files are made from the Markdown whenever someone asks for one.

## Rationale

- Two copies of the same fact drift apart. With one source, the page, the search, the assistant and the download can't disagree.
- A diagram kept as a picture can't be searched, checked or compared, and only the person with the original file can change it.
- The AI reviewers read the same text that people do.

A design written without the template's tables shows fewer key facts. The drawing covers flowcharts only, and any other kind of Mermaid diagram shows as its code.
