# 0024. Give the engine its own container

**Status:** agreed, 23 December 2026

## Decision

The engine that runs the reviews gets its own container.

## Why

Several reviews can run at once, and the rest can switch off when nobody's using it.
