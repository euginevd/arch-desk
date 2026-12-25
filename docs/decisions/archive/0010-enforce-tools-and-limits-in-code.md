# 0010. Enforce tools and limits in code

**Status:** Superseded by [0083](../0083-ai-reviewers.md), 25 December 2026. Accepted 23 December 2026.

## Decision

The engine enforces each agent's tools and limits in code ([Architecture 3](../../architecture.md#3-agent-files)).

## Rationale

A rule in a prompt can be ignored, and one in code can't.
