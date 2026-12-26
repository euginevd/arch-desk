# 007. Teams

**Status:** Accepted, 25 December 2026

## Context

Reviewing a design, testing what was built and planning across every system are different jobs. Not every organisation wants all three.

## Risks

Work falls between two teams, or people see products that don't matter to them.

## Decision

There are three teams of agents: Architecture, Assurance and Portfolio. Each is a product that can run alone.

- **Shape:** every team has a lead and only the specialists it needs, with two-word names. An agent is separate only when it needs its own tools, or has to give an independent view. Otherwise it's another job for an agent that's there.
- **Jobs:** each job has only its own parts of the work, its own limits and no tool. Code sets that, not the prompt.
- **Outside the teams:** the app has six helpers. Ask the desk answers questions, the request helper talks through a request, the request adviser suggests an answer to its sponsor, the case writer drafts its business case, the design writer helps write a design, and the design checker reads it before it's sent.
- **Switches:** each team can be on or off, and one always stays on unless Requests is ([015](015-features.md)).
- **Portfolio Team:** one planner checks every system, and the lead puts the changes in order and writes the plan. Its list of systems comes with the organisation's rules ([006](006-standards.md)).

## Rationale

- Fewer agents cost less, and there's less to test, explain and keep up to date.
- The one that writes a plan or a decision isn't the only one that looked for problems.
- An organisation sees only what matters to it.
- Someone has to look at every system at once, not one design at a time.
- The rules are already connected and checked, so the list of systems needs no second connection.

## Implications

- A team can't rely on another one being switched on.
- A new team needs a lead, a reason for each specialist and a page of its own.

## Review

Look at this again if one agent's scores fall because it has too many jobs.

Each team's agents are in [AI reviewers](../ai-reviewers.md), [Analysts](../analysts.md) and [Planners](../planners.md).
