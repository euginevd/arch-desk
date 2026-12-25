# 0077. Let the owner run tests on their own Claude plan

**Status:** Superseded by [0079](../0079-claude-plan.md), 25 December 2026. Accepted 25 December 2026.

Builds on [0055](0055-let-a-model-help-write-before-it-reviews.md), where the app uses an API key.

## Decision

A test run can use the owner's own Claude plan instead of API credit. A test run means scoring the reviewers on made-up designs, from the command line or the AI model page.

- **Reviews never do.** A design someone submits is always reviewed on an API key.
- **Only in a demo.** The switch is in Platform, Features ([0078](../0078-switch-every-feature-in-one-place.md)). A real install has no switch, no route for it, and no Claude Code in its image.
- **Off until the owner turns it on**, and only once their token is in `.env`.
- **It never costs extra.** The run stops at the plan's limit, or if the plan starts charging for extra use. It never moves to the API key by itself.
- **Every score says so.** The answers from each way are kept apart, and a score run on a plan is marked.

## Rationale

A full comparison costs tens of dollars, and the plan is already paid for.

Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) say plans are for ordinary, individual use, and people building a product should use an API key. This is one person testing their own work with their own token. Its rules don't name this case, so if anyone else is going to use the demo, leave the token out.

## Implications

### What it can't do

It runs through Claude Code, which adds a little of its own to the prompt. So its scores may not match the API key's. Compare a few designs both ways before relying on one, and use an API key for the score a release ships with.

Only the reviewers can run on it. The assistant's and the planners' tests use tools, so they stay on the API key.
