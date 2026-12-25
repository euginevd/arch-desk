# 0082. Teams

**Status:** Accepted, 25 December 2026

Replaces [0005](archive/0005-give-every-team-the-same-shape.md), [0015](archive/0015-give-portfolio-team-five-planners.md), [0016](archive/0016-take-the-list-of-systems-from-git.md) and [0075](archive/0075-let-each-team-run-alone.md).

## Context

Reviewing a design, testing what was built and planning across every system are different jobs. Not every organisation wants all three.

## Risks

Work falls between two teams, or people see products that don't matter to them.

## Decision

There are three teams of agents: Architecture, Assurance and Portfolio. Each is a product that can run alone.

- **Shape:** every team has a lead and four specialists, with two-word names.
- **Switches:** each team can be on or off, and one always stays on ([0078](0078-switch-every-feature-in-one-place.md)).
- **Order:** Architecture is built first.
- **Portfolio Team:** a lead, and application, technology, cost and roadmap planners. Its page is called Planners, and its list of systems comes from Git.

## Rationale

- With one shape, it's clear who does what, and a new team can copy the pattern.
- An organisation sees only what matters to it.
- Someone has to look at every system at once, not one design at a time.
- The rules already come from Git, so the list of systems does too.

## Implications

- A team can't rely on another one being switched on.
- A new team needs a lead, four specialists and a page of its own.

## Review

Look at this again if a job doesn't fit a lead and four specialists.

Each team's agents are in [AI reviewers](../ai-reviewers.md), [Analysts](../analysts.md) and [Planners](../planners.md).
