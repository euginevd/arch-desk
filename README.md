# ask-desk

A live "Ask a desk" chat for [arcvault.com.au](https://arcvault.com.au). Visitors ask a cloud or AI security question and an agent answers. It is a working demo and a portfolio piece, built in the open.

**Status:** M1, simple ask-desk. One agent, answering from the ArcVault site's content only.

## Stack

- TypeScript on Cloudflare Workers
- [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) with `@cloudflare/ai-chat` (one Durable Object per conversation)
- Claude via the Anthropic API, through the AI SDK

## Layout

```
src/
  index.ts            Worker entry and routing
  env.ts              Bindings and secrets
  agents/             One file per agent, plus its profile (model, prompt)
  knowledge/          Site content the agent answers from        (Issue 3)
  guardrails/         Rate limit, input checks                   (Issue 5)
  desks/              Per-desk jobs: cloud, arch, partner        (M2)
  tools/              MCP tools over demo data                   (M3)
widget/               Embeddable "Ask a desk" launcher and panel (Issue 4)
evals/                Fixed test questions, re-run after changes (Issue 7)
public/               Local test page for wrangler dev
```

Folders marked with an issue or milestone are created when that work lands.

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # add your Anthropic API key
npm run dev                      # wrangler dev, test page at http://localhost:8787
```

## Deploy

Deploys run through Cloudflare Workers Builds on every push to `main`. Set the key once with `npx wrangler secret put ANTHROPIC_API_KEY`.

## Guardrails

Demo data only, a rate limit per visitor, no personal data stored, and a clear note in the panel that it is a demo.
