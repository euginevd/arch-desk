# 0047. Give templates versions

**Status:** Superseded by [0086](../0086-solution-designs.md), 25 December 2026. Accepted 23 December 2026. How a design moves to a newer one is *proposed*

## Decision

Every template has a version, and every document made from it says which one it's in. Word shows it at the foot of each page.

- A new design uses the newest version, or the one an administrator picks.
- A design is checked against the version it was written in.
- A signed design stays on its version. When someone revises it, it moves to the version in use, and they're shown the new sections.
- Old versions are kept in the code (`packages/checks/src/templates.ts`).

## Rationale

The template will change. Without versions, a better template would make every signed design look unfinished.
