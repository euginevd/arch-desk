# 0081. Product

**Status:** Accepted, 25 December 2026

Replaces [0002](archive/0002-run-as-an-open-source-project.md), [0004](archive/0004-offer-three-deployment-options.md), [0019](archive/0019-install-the-skills-as-one-plugin.md), [0059](archive/0059-build-it-up-from-real-use.md) and [0060](archive/0060-write-down-what-isnt-built.md).

## Context

Architects review designs by hand, and every organisation has its own cloud, tools and rules. We had to settle what arch-desk is, who runs it and how people get it.

## Risks

We build a service nobody asked for, or claim something works when it doesn't.

## Decision

arch-desk is an open source project, not a paid service. Each organisation runs its own copy, in one of three ways:

- **Skills:** installed as one plugin, inside the coding agent people already use.
- **Container:** on one machine, with one command.
- **Self-hosted:** in the organisation's own cloud ([0090](0090-hosting.md)).

It's first for a small team of architects, and it's built up from their feedback. Where a limit stops something from running, the docs say so and explain how it would be done.

## Rationale

- An organisation that runs its own copy leaves us less to build and look after.
- Skills and Container are the quickest to try, so they came first.
- One plugin lets people review designs in their own project, and its updates arrive together.
- Real use shows what's worth building next.
- A gap with a written answer is still useful. One nobody mentions isn't.

## Implications

- All three ways use the same agents and rules.
- Nobody runs it for an organisation, so each one looks after its own copy.

## Review

Look at this again once the first team has used it, to decide whether to take it further.

What runs in each option is in [Architecture 7](../architecture.md#7-deployment).
