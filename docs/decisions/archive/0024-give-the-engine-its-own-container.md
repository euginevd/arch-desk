# 0024. Give the engine its own container

**Status:** Superseded by [0090](../0090-hosting.md), 25 December 2026. Accepted 23 December 2026.

## Decision

The engine that runs the reviews gets its own container.

## Rationale

Several reviews can run at once, and the rest can switch off when nobody's using it.
