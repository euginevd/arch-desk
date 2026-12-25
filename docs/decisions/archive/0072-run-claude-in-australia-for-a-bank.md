# 0072. Run Claude in Australia for a bank

**Status:** Superseded by [0089](../0089-ai-models.md), 25 December 2026. Accepted 24 December 2026.

## Decision

For a bank, Claude runs through Amazon Bedrock in Australia. The operator picks the model and the route, and a local model has to work too.

None of that is built yet. Today arch-desk uses Claude straight from Anthropic, which has no Australian choice, so only made-up designs should go through it. Connecting Bedrock takes an AWS account, a new connection in the engine beside the Anthropic one, and only model names that start with `au.`, which keep the work in Sydney and Melbourne. The accuracy tests run again before anyone switches.

## Rationale

The model reads the whole design, so the design goes wherever the model runs. A bank may not be allowed to send it overseas, and each organisation has its own rules.
