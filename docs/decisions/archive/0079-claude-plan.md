# 0079. Claude plan

**Status:** Superseded by [009](../009-ai-models.md), 25 December 2026. Accepted 25 December 2026.

Replaces [0077](0077-run-tests-on-the-owners-plan.md), which covered test runs only.

## Context

The API credit is spent. The owner's own Claude plan is already paid for, and it can do the same work through Claude Code.

## Risks

- Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) say plans are for ordinary, individual use, and people building a product should use an API key. They don't name this case.
- A plan has limits, so work can stop part way.
- Claude Code adds a little of its own to the prompt, so a score may not match the API key's.

## Decision

In a demo, the owner's plan does the work that calls a model, once their token is in the settings file.

- **Writing help** uses it whenever the token is there.
- **Test runs** use it once an admin turns that on.
- **Reviews never do.** A demo's reviews use built-in checks, and a real install's use an API key.
- **It never falls back to the API key.** Work stops at the plan's limit, or if the plan starts charging for extra use.
- **Never in a real install.** The code only reaches a plan in a demo, and a real install's image has no Claude Code.

## Rationale

One person trying their own work with their own token is close to ordinary use. An app other people sign in to isn't, so the token stays out of any demo they use.

## Alternatives

- **Buy more API credit.** It's the way for a real install, and costs money for each test.
- **Turn writing help off.** It costs nothing, but the demo loses the one place a model works.

## Implications

- Work on a plan isn't counted in the monthly budget. A score run on one says so.
- Only agents without tools can use it. The assistant and the planners can't.

## Review

Look again if Anthropic changes its rules, or before anyone but the owner uses the demo.
