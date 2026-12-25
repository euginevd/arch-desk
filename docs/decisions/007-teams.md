# 007. Teams

**Status:** Accepted, 25 December 2026

## Context

Reviewing a design, testing what was built and planning across every system are different jobs. Not every organisation wants all three.

## Risks

Work falls between two teams, or people see products that don't matter to them.

## Decision

There are three teams of agents: Architecture, Assurance and Portfolio. Each is a product that can run alone.

- **Shape:** every team has a lead and four specialists, with two-word names.
- **Switches:** each team can be on or off, and one always stays on ([015](015-features.md)).
- **Portfolio Team:** a lead, and application, technology, cost and roadmap planners. Its list of systems comes with the organisation's rules ([006](006-standards.md)).

## Rationale

- With one shape, it's clear who does what, and a new team can copy the pattern.
- An organisation sees only what matters to it.
- Someone has to look at every system at once, not one design at a time.
- The rules are already connected and checked, so the list of systems needs no second connection.

## Implications

- A team can't rely on another one being switched on.
- A new team needs a lead, four specialists and a page of its own.

## Review

Look at this again if a job doesn't fit a lead and four specialists.

Each team's agents are in [AI reviewers](../ai-reviewers.md), [Analysts](../analysts.md) and [Planners](../planners.md).
