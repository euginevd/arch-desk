# 005. Solution designs

**Status:** Accepted, 25 December 2026

## Context

Designs arrive in any layout, often with gaps, and diagrams come as pictures. People, code and AI reviewers all have to read the same thing.

## Risks

A reviewer signs a design that's missing something, or that says something different from what the team meant.

## Decision

Every design becomes one standard solution design, kept as Markdown. Everything else, such as the key facts and downloads, is made from it.

- **Needed first:** a short summary, a diagram, the data and how sensitive it is, and the systems it touches.
- **Uploads:** Desk rewrites one into the template. The requester approves it before it's sent, and the upload stays attached.
- **Gaps:** filled one question at a time, starting from what's already there.
- **Diagrams:** kept as Mermaid text. Desk redraws a picture only when asked, and a person checks it before it goes in.
- **Templates:** each has a version. A design is checked against the version it was written in, and a signed one stays on it until it's revised.
- **Comments:** on exact words, kept beside the design and never in it.
- **Downloads:** an approved design comes as PDF, Word or Markdown. It isn't published to Confluence, SharePoint or Notion.

## Rationale

- Two copies of the same fact drift apart. With one source, they can't disagree.
- Every design looks the same to the reviewer, and the requester stands behind the wording.
- Checking an answer is quicker than filling in an empty box.
- A picture can't be searched, checked or compared, and an arrow redrawn the wrong way would mislead a review.
- Without versions, a better template would make every signed design look unfinished.

## Alternatives

- **A ready-made comment tool:** the one we looked at is a paid product. Building it keeps comments in the organisation's own database.

## Implications

- A fact the design doesn't give is shown as missing, not guessed.
- Only flowcharts are drawn. Any other Mermaid diagram shows as its code.

## Review

Look at this again if many designs need a kind of diagram that a flowchart can't show.

How it all works on screen is in [Experience 2.8](../experience.md#28-solution-designs).
