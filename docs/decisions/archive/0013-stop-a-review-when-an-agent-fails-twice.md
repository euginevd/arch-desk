# 0013. Stop a review when an agent fails twice

**Status:** Superseded by [0083](../0083-ai-reviewers.md), 25 December 2026. Accepted 23 December 2026.

## Decision

A failed agent retries once, then the review stops, and a review with a gap can't be signed ([AI reviewers 2.3](../../ai-reviewers.md#23-failures)).

## Rationale

A missing answer never passes for a clean one.
