# ask-desk

A live agent desk for [arcvault.com.au](https://arcvault.com.au). Visitors pick a desk and watch an agent work: it calls tools over demo data, shows every step, and builds a ranked report with fixes. It is a working demo and a portfolio piece.

**Status:** desk page live with three desks (cloud, arch, partner) running real tool calls over demo data.

## Stack

- TypeScript on Cloudflare Workers
- [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) with `@cloudflare/ai-chat` (one Durable Object per conversation)
- Claude via the Anthropic API, through the AI SDK

## Layout

```
src/
  index.ts            Worker entry: visitor limit, /agents/* routing, static files
  env.ts              Bindings and secrets
  agents/             The agent (chat-agent.ts) and its profile (model, prompt, limits)
  desks/              One file per desk (cloud, arch, partner): instructions + tools
    data/             Demo data the desk tools read (no real accounts or customers)
    report.ts         publish_report: the structured report every desk ends with
  guardrails/         Rate limit and per-session turn cap
widget/src/
  shared/             Connection, tokens, icons, markdown used by both scripts
  launcher/           "Ask a desk" pill and panel, built to public/widget.js
  desk/               The full desk page <ask-desk-page>, built to public/desk.js
evals/                Fixed test questions, re-run after changes (later)
public/               Test pages: index.html (launcher), desk.html (desk page)
```

## Embed

```html
<!-- desk page -->
<script src="https://ask-desk.arcvault-site.workers.dev/desk.js" defer></script>
<ask-desk-page desk="cloud"></ask-desk-page>

<!-- launcher pill and panel -->
<script src="https://ask-desk.arcvault-site.workers.dev/widget.js" defer data-expand-url="/desk"></script>
```

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # add your Anthropic API key
npm run dev                      # wrangler dev, test page at http://localhost:8787
```

## Deploy

Deploys run through Cloudflare Workers Builds on every push to `main`. Set the secrets once: `npx wrangler secret put ANTHROPIC_API_KEY` and, if the key is not scoped to a workspace, `ANTHROPIC_WORKSPACE_ID`.

## Guardrails

Demo data only, a rate limit per visitor, no personal data stored, and a clear note in the panel that it is a demo.
