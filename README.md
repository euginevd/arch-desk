# arch-desk

The product behind ArcVault's arch-desk service, for [arcvault.com.au](https://arcvault.com.au). Its first job is the **Agent go-live review**: review agents take an AI agent through ArcVault's method (Assess → Fix → Prevent → Prove) and reach a go-live decision that a senior architect signs off. See [PLAN.md](PLAN.md) for the goal, the research, the method and teams, and the milestones; the work itself is in this repo's issues. Notes for Claude are in [CLAUDE.md](CLAUDE.md).

**Status:** the current code is the first arch desk: a design review over sample architectures, with live tool calls, a trace and a report. The go-live review is being built on it, starting with M1: a mini claims agent in this repo, tested by a basic reviewer, every step visible.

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
  desks/              The arch desk: instructions + tools
    data/             Demo data the desk tools read (no real accounts or customers)
    report.ts         publish_report: the structured report every desk ends with
  guardrails/         Rate limit and per-session turn cap
widget/src/
  shared/             Connection, tokens, icons, markdown used by both scripts
  launcher/           "Ask ArcVault" pill and panel, built to public/widget.js
  desk/               The full desk page <arch-desk-page>, built to public/desk.js
evals/                Fixed test questions, re-run after changes (later)
public/               Test pages: index.html (launcher), desk.html (desk page)
```

## Embed

```html
<!-- desk page -->
<script src="https://arch-desk.arcvault-site.workers.dev/desk.js" defer></script>
<arch-desk-page></arch-desk-page>

<!-- launcher pill and panel -->
<script src="https://arch-desk.arcvault-site.workers.dev/widget.js" defer data-expand-url="/desk"></script>
```

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # add your Anthropic API key
npm run dev                      # wrangler dev, test page at http://localhost:8787
```

## Deploy

Not deployed yet. Deploy by hand with `npx wrangler deploy` (a push doesn't deploy). Set the secrets once: `npx wrangler secret put ANTHROPIC_API_KEY` and, if the key is not scoped to a workspace, `ANTHROPIC_WORKSPACE_ID`.

## Guardrails

Demo data only, a rate limit per visitor, no personal data stored, and a clear note in the panel that it is a demo.
