# 0068. Call only people architects

**Status:** Superseded by [0083](../0083-ai-reviewers.md), 25 December 2026. Accepted 24 December 2026.

## Decision

"Architect" only ever means a person, by title or by role. The AI ones are AI architecture reviewers: the Enterprise, Domain, Solution, Security and Chief reviewers, always in that order.

Their folders and version names still end in `-architect`, such as `security-architect@1.2.0`. Signed records and accuracy scores point to those names, so they stay.

## Rationale

Nobody mistakes an AI review for the decision of the architect who's accountable.
