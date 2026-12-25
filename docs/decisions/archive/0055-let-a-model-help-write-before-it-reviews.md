# 0055. Let a model help write before it reviews

**Status:** Superseded by [0089](../0089-ai-models.md), 25 December 2026. Accepted 23 December 2026. The details below are *proposed*

## Decision

A model can help a requester write their design while the reviews still run on built-in checks. `WRITING_HELP` turns it on, and it's off on a new install.

Only the design writer gets the model. It turns a short note into a paragraph, or suggests an answer for a gap from what the design says. It has no tools and opens no files. What's typed goes through the first gate before it's sent.

It never saves anything. The person checks the words, changes them and saves them. Code turns down an answer with a number, or a name in capitals, that's in neither the note nor the design. When something is missing, it asks.

In a real install it uses an API key, not someone's own Claude subscription. A demo can use the owner's ([0079](../0079-claude-plan.md)). Anthropic's [rules](https://code.claude.com/docs/en/legal-and-compliance) say people building an app should use a key.

For a bank, the choice stays Claude on Amazon Bedrock in Australia.

## Rationale

People don't type much, so an empty box stays empty. Checking a paragraph is quicker than writing one. A person reads every word before it's kept, so it's a safer first use of a model than a review.

## Implications

### What it can't do

Code can't spot every made-up name, only the ones in capitals. That's why the person still checks it.
