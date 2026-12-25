# 0089. AI models

**Status:** Accepted, 25 December 2026

Replaces [0036](archive/0036-switch-only-to-a-scored-model.md), [0044](archive/0044-set-starting-targets-and-pass-marks.md), [0055](archive/0055-let-a-model-help-write-before-it-reviews.md), [0072](archive/0072-run-claude-in-australia-for-a-bank.md), [0076](archive/0076-pick-the-cheapest-model-that-passes.md) and [0077](archive/0077-run-tests-on-the-owners-plan.md).

## Context

Agents can run on different Claude models, which differ in cost and false alarms. The model reads the whole design, so where it runs matters too.

## Risks

A model misses a serious problem without anyone knowing, or a design goes to a country it isn't allowed in.

## Decision

Each agent gets the cheapest model that passes its test, and an operator can switch only to a model that every agent has a score on.

- **To pick a model:** it finds at least 9 in 10 serious problems, follows no planted instruction, and has false alarms in no more than 1 in 10 of its findings.
- **To release an agent:** the marks in [Testing 3](../testing.md#3-pass-marks), which allow 1 in 5. They're starting points.
- **Now:** Sonnet for the Chief, Enterprise, Solution and Security reviewers, and Haiku for the Domain reviewer. An agent moves up to Opus only when its own model falls short and Opus passes.
- **For a bank:** Claude on Amazon Bedrock in Australia. A local model has to work too. Neither is built.
- **Help with writing:** a model can help a requester write while reviews still run on built-in checks. It's off on a new install, saves nothing itself, and its details are *proposed*.
- **Keys:** the app uses an API key. Only a demo's test runs can use the owner's own Claude plan, and a review never does.

## Rationale

- On 22 designs, all three models found every planted problem, so false alarms and cost decide ([results](../../evals/reef/README.md)).
- Haiku was over the limit for four agents. Sonnet passed for all five, and Opus costs about 60% more.
- Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) say people building a product should use an API key. They don't name one person testing their own work on their own plan, so leave the token out of a demo others use.

## Implications

- Until Bedrock is connected, designs go straight to Anthropic, which has no Australian choice. Use only made-up ones.
- The app sets one model for all five agents, so a mix is advice for now.
- The 1 in 10 limit was set after seeing these results, so the next test is its first fair one.
- Scores from a plan may not match an API key's. Use a key for the score a release ships with.

## Review

Look at this again when an agent changes, a new model comes out, or a harder test shows Opus finding what Sonnet misses.

Connecting Bedrock is in [Architecture 6](../architecture.md#6-models), and running tests on a plan is in [Testing 8](../testing.md#8-testing-on-your-own-claude-plan).
