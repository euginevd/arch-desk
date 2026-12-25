# 0086. Solution designs

**Status:** Accepted, 25 December 2026

Replaces [0007](archive/0007-require-four-things-in-every-design.md), [0047](archive/0047-give-templates-versions.md), [0048](archive/0048-build-comments-into-the-app.md), [0052](archive/0052-keep-one-source-for-each-design.md), [0053](archive/0053-redraw-pictures-as-text.md), [0061](archive/0061-rewrite-every-upload-into-one-template.md), [0062](archive/0062-ask-one-question-at-a-time.md) and [0063](archive/0063-download-now-and-publish-later.md).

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
- **Templates:** each has a version. A design is checked against the version it was written in, and a signed one stays on it until it's revised. How it moves to a newer one is *proposed*.
- **Comments:** on exact words, kept beside the design and never in it.
- **Downloads:** an approved design comes as PDF, Word or Markdown. Publishing to Confluence, SharePoint or Notion isn't being built, and shows as not connected.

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
- Redrawing a picture hasn't been tried with a real model.

## Review

Look at this again if many designs need a kind of diagram that a flowchart can't show.

How it all works on screen is in [Experience 2.8](../experience.md#28-solution-designs).
