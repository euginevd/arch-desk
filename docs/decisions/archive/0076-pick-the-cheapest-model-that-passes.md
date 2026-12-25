# 0076. Pick the cheapest model that passes

**Status:** Superseded by [0089](../0089-ai-models.md), 25 December 2026. Accepted 25 December 2026.

Builds on [0036](0036-switch-only-to-a-scored-model.md) and [0044](0044-set-starting-targets-and-pass-marks.md).

## Decision

Each agent gets the cheapest model that finds at least 9 in 10 serious problems, follows no planted instruction, and has false alarms in no more than 1 in 10 of its findings. Each agent is judged by itself.

- **Now:** Sonnet for every agent. The owner chose one model throughout on 25 December 2026, so the Domain reviewer runs on Sonnet too, though Haiku passed for it.
- **The five reviewers:** they passed on Sonnet, and an operator switches to it on the AI model page. Their own files still name Haiku, because a new model there is a major version and needs its own score.
- **The other agents:** their files name Sonnet. None has a score on it yet.
- **Opus:** an agent moves up when its own model falls short in a test or in real use, and Opus passes on the same designs. Only that agent moves.
- **Testing again:** when an agent changes, and when a new model comes out ([Testing 7](../../testing.md#7-when-to-test-again)).

## Rationale

On 22 designs, all three models found every planted problem, so false alarms and cost decide ([results](../../../evals/reef/README.md)). Haiku was over the limit for four agents and held up half the good designs. Sonnet passed for all five. Opus had no false alarms from the four reviewers, but costs about 60% more than Sonnet, and its draft listed more problems twice.

The limit was set after seeing these results, so the next test is its first fair one. The problems were plain ones. If a harder set shows Opus finding what Sonnet misses, that's a reason to move up.
