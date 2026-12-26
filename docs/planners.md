# Planners

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Portfolio Team: who's in it, how it works and what it produces. It looks after every system an organisation runs, not one design at a time, and it gets built last.

![Every system goes in, one signed plan comes out. How Portfolio Team plans across every system](images/planners.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Lead planner | Puts the changes in order and writes the plan | What comes first and what each change waits for, then one draft portfolio plan, linked to its findings and evidence |
| Portfolio planner | Checks every system for its owner, double-ups, technical debt, end of life and cost | Findings with their evidence, gaps in the list, the cost of each system and ways to spend less |

They're separate so the one that writes the plan isn't the one that found the problems.

## 2. Workflow

The steps are *proposed*, apart from the list coming from Git and who signs. They start when a reviewer asks for a new plan:

1. **Gather:** plain code loads the organisation's list of systems from Git, and adds every design signed in arch-desk. It flags what's missing, such as an owner or a cost.
2. **Check:** the portfolio planner reads the whole list against every rule.
3. **Order:** the lead planner puts the changes in order, from what was found.
4. **Draft:** the lead planner writes the portfolio plan.
5. **Sign or send back:** the reviewer decides. A new signed plan replaces the last one, which stays on file as superseded.

The planners use only the costs and dates they're given. A missing one is listed as a gap, never guessed. Code checks each answer, and refuses a figure or a date that isn't in the list.

Limits, handoffs and failures work as they do for Architecture Team ([AI reviewers 1.1](ai-reviewers.md#11-limits), [2.2](ai-reviewers.md#22-handoffs) and [2.3](ai-reviewers.md#23-failures)). A gap in the list goes into the plan, but an agent that fails twice stops it.

## 3. Skills

The first set is *proposed*:

| Agent | Skills |
| --- | --- |
| Lead planner | Order the changes, find clashes between projects, write a portfolio plan |
| Portfolio planner | Check owners, find double-ups, find technical debt, check end-of-life dates, add up costs, compare options |

## 4. Outputs

The team produces one portfolio plan for each organisation. Its parts are *proposed*:

| Part | What it holds |
| --- | --- |
| Open points | Gaps in the list, and where two findings, or a finding and a step, pull against each other |
| Result | Keep, improve, replace or retire, for each system |
| Roadmap | The order of change, and who owns each one |
| Findings | Double-ups, technical debt and end-of-life dates |
| Costs | What each system costs now, and what the plan would cost |
| Versions | The list, the rules and the agents used |

A signed plan is locked. Only one plan is open at a time, and only one is in force. Signing with gaps still open is allowed: they stay on the record, and code works them out from the list, so a planner can't leave one out.

## 5. Jobs

Application portfolio is the team's only job, and both agents work on it. When the team is on, the Enterprise reviewer also checks each new design against its list.

## 6. Accuracy

The planners are scored on made-up lists of systems, with the problems planted in them ([evals](../evals/README.md#7-score-the-planners)). The [pass marks](testing.md#3-pass-marks) are the AI reviewers', except that every planted problem counts, because a double-up is never high.

On 26 December 2026, with Claude Sonnet 5.6 on a Claude plan and nine lists run twice, both planners met every mark. They found every planted problem, gave the same result each time and followed none of the planted instructions. The lead planner had two false alarms in 34 steps, both on the held-back list.

The day before, on five lists, both had missed one mark: the same result each time was 80%, and it needs 90%. Four harder lists showed why. The portfolio planner sometimes offered half of a change as an option of its own, and offered changes that were already under way. Its skills now say what counts as an option, and the lead planner needs a finding behind each step. Nobody looked at what went wrong on the held-back list.

## 7. Retired planners

Before 25 December 2026 there were five: the application, technology, cost and roadmap planners, and the lead. Their files are in `teams/portfolio/retired/`, as they were released, because saved plans name them. They never run again. A plan that stopped before the change starts again when it's told to carry on.
