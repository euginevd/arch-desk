# 0048. Build comments into the app

**Status:** Superseded by [0086](../0086-solution-designs.md), 25 December 2026. Accepted 23 December 2026.

## Decision

People comment on exact words in a design, reply and resolve ([Experience 2.7](../../experience.md#27-messages)). We build this ourselves. A comment is stored beside the design, encrypted the same way, and is found again in each new version by its heading, its words and the words around them.

## Rationale

The ready-made comment part we looked at is a paid product. Building it keeps comments in the organisation's own database with the design. A sent design is locked, so comments don't need live editing to work.
