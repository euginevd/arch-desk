# Planners

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Portfolio Team: who's in it, how it works and what it produces. It looks after every system an organisation runs, not one design at a time, and it gets built last.

![Every system goes in, one signed plan comes out. How Portfolio Team plans across every system](images/planners.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Lead planner | Hands out the work and joins up the answers | One draft portfolio plan, linked to its findings and evidence |
| Application planner | Checks every application, its owner and any double-ups | Applications with no owner, and ones that do the same job |
| Technology planner | Checks technical debt and what's reaching end of life | What has to be replaced, and by when |
| Cost planner | Checks what each system costs to run and change | The cost of each system, and any figure that's missing |
| Roadmap planner | Works out the order of change across projects | What comes first, and what each change waits for |

## 2. Workflow

The steps are *proposed*, apart from the list coming from Git and who signs. They start when an architect asks for a new plan:

1. **Gather:** plain code loads the organisation's list of systems from Git, and adds every design signed in arch-desk. It flags what's missing, such as an owner or a cost.
2. **Hand out:** the lead planner gives each planner the systems and the rules they need.
3. **Check:** the application, technology and cost planners work at the same time.
4. **Order:** the roadmap planner puts the changes in order, from what those three found.
5. **Draft:** the lead planner writes the portfolio plan.
6. **Sign or send back:** the reviewer decides. A new signed plan replaces the last one, which stays on file as superseded.

The planners use only the costs and dates they're given. A missing one is listed as a gap, never guessed. Code checks each answer, and refuses a figure or a date that isn't in the list.

Limits, handoffs and failures work as they do for Architecture Team ([AI reviewers 1.1](ai-reviewers.md#11-limits), [2.2](ai-reviewers.md#22-handoffs) and [2.3](ai-reviewers.md#23-failures)). A gap in the list goes into the plan, but an agent that fails twice stops it.

## 3. Skills

The first set is *proposed*:

| Agent | Skills |
| --- | --- |
| Lead planner | Scope a plan, write a portfolio plan |
| Application planner | Check owners, find double-ups |
| Technology planner | Find technical debt, check end-of-life dates |
| Cost planner | Add up costs, compare options |
| Roadmap planner | Order the changes, find clashes between projects |

## 4. Outputs

The team produces one portfolio plan for each organisation. Its parts are *proposed*:

| Part | What it holds |
| --- | --- |
| Open points | Gaps in the list, and where the planners disagree |
| Result | Keep, improve, replace or retire, for each system |
| Roadmap | The order of change, and who owns each one |
| Findings | Double-ups, technical debt and end-of-life dates |
| Costs | What each system costs now, and what the plan would cost |
| Versions | The list, the rules and the agents used |

A signed plan is locked. Only one plan is open at a time, and only one is in force. Signing with gaps still open is allowed: they stay on the record, and code works them out from the list, so no planner can leave one out.

## 5. Jobs

Application portfolio is the team's only job, and all five agents work on it. When the team is on, the Enterprise reviewer also checks each new design against its list.

## 6. Accuracy

The planners are scored on made-up lists of systems, with the problems planted in them ([evals](../evals/README.md#7-score-the-planners)). The [pass marks](testing.md#3-pass-marks) are the AI reviewers', except that every planted problem counts, because a double-up is never high.
