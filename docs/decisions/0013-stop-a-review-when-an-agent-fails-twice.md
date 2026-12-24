# 0013. Stop a review when an agent fails twice

**Status:** agreed, 23 December 2026

## Decision

A failed agent retries once, then the review stops, and a review with a gap can't be signed ([AI reviewers 2.3](../ai-reviewers.md#23-failures)).

## Why

A missing answer never passes for a clean one.
