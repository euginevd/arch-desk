# 009. AI models

**Status:** Accepted, 25 December 2026

## Context

Agents can run on different Claude models, which differ in cost and false alarms. The model reads the whole design, so where it runs matters too.

## Risks

A model misses a serious problem without anyone knowing, or a design goes to a country it isn't allowed in.

## Decision

Every agent uses Claude Sonnet, through Amazon Bedrock in Sydney and Melbourne.

- **To pick a model:** it's the cheapest one that passes for every agent. It finds at least 9 in 10 serious problems, follows no planted instruction, and has false alarms in no more than 1 in 10 of its findings. Each agent is measured on its own.
- **To move an agent up to Opus:** Sonnet falls short for that agent, and Opus passes.
- **To switch:** an admin can choose only a model that every agent has a score on.
- **To release an agent:** it meets the marks in [Testing 3](../testing.md#3-pass-marks), which allow more false alarms.
- **Another model:** an organisation can use its own, such as one on its own machines, if it passes the same tests.
- **Help with writing:** a model can help a requester write. It's off on a new install, and saves nothing itself.
- **A demo:** goes straight to Anthropic, with made-up designs only. One switch moves everything in it to the owner's own Claude plan, reviews included. When the plan reaches its limit the work stops, and it never moves to an API key. A real install can't use a plan.

## Rationale

- Bedrock keeps designs in Australia, which Anthropic's own service can't.
- On 22 designs, all three models found every planted problem, so false alarms and cost decide ([results](../../evals/reef/README.md)).
- Haiku was over the limit for four agents. Sonnet passed for all five, and Opus costs about 60% more.
- One model for every agent is simpler to test and explain.
- Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) say people building a product should use an API key. One person trying their own work on their own plan is close to ordinary use, and an app other people sign in to isn't.

## Alternatives

- **Haiku for the agent it passed for:** cheaper, but a second model to test and explain.
- **Anthropic's own service for real designs:** it has no Australian choice.

## Implications

- An organisation needs an Amazon Web Services account, wherever the rest of arch-desk runs.
- A model is tested on Bedrock before a real design goes to it.
- The 1 in 10 limit was set after seeing these results, so they aren't a fair test of it.
- Work on a plan isn't counted in the budget, and its scores may not match. A release needs a score from the service it will run on.

## Review

Look at this again when an agent changes, a new model comes out, a harder test shows Opus finding what Sonnet misses, or Anthropic changes its rules on plans.

How the models connect is in [Architecture 6](../architecture.md#6-models), and using a plan is in [Testing 8](../testing.md#8-using-your-own-claude-plan).
