# Architects

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

Everything about Architecture Team: who's in it, how it works and what it produces. It gets built first.

![Four architects review, one draft goes to a person. How Architecture Team reviews a design](images/architects.svg)

## 1. Agents

| Agent | What it does | What it hands over |
| --- | --- | --- |
| Chief architect | Takes the design in, hands out the work and joins up the answers | One draft decision record, linked to its findings and evidence |
| Enterprise architect | Checks the fit with goals, principles and what already exists | Clashes with a goal or principle, and anything built twice |
| Domain architect | Checks business, data, application and technology standards, including who owns the data and where it's kept | Where the design breaks a standard |
| Solution architect | Checks requirements, trade-offs and cost | Requirements that aren't met, and the trade-offs behind the design |
| Security architect | Checks trust boundaries, threats and controls | Threats, missing controls and the risk that's left |

### 1.1 Limits

Each agent reads only what its part needs, plus past decisions where they help:

| Agent | Reads |
| --- | --- |
| Chief architect | The design, every finding and the rules they name |
| Enterprise architect | The summary, the systems it touches and the principles |
| Domain architect | The data, the systems and the standards for them |
| Solution architect | The whole design, its requirements and the patterns |
| Security architect | The diagram, the data and the security rules |

None of them can:

- change a design, sign or accept a risk
- go on the internet
- talk to another agent directly

A PDF also goes whole, up to 20 pages and 10 MB, to the solution and security architects, because they read the diagram. Past that they read only its words, and the named architect is told.

The engine enforces all of this in code ([Architecture 3](architecture.md#3-agent-files)). It hands each agent only what's in the table, and gives it no tool for the rest.

## 2. Workflow

Every design goes through the same five steps:

1. **Intake:** plain code checks for the four things in 2.1. If one is missing, the design goes straight back before any agent reads it.
2. **Hand out:** the chief architect gives each architect the parts of the design and the rules they need.
3. **Review:** the four work at the same time and don't see each other's answers, so a disagreement is a real one.
4. **Join:** the chief architect waits for all four, then merges their findings into one draft.
5. **Sign or send back:** a design that's sent back returns as a new version, and starts again at intake.

### 2.1 Intake

A design needs four things before a review starts:

| Needed | What it says |
| --- | --- |
| Summary | What it's for, who uses it and what changes, in a page or less |
| Diagram | The main parts, and how data moves between them |
| Data | What data it handles, and how sensitive that is |
| Systems | Every system it touches |

Intake looks for a heading for each one. Anything it can't find goes back to the project team, with a list of what to add. It checks only that they're there. The architects judge whether they're right.

### 2.2 Handoffs

Agents don't chat. Everything goes through one shared review record, and code checks the format of each entry before the next step starts.

| Handoff | From and to | Holds |
| --- | --- | --- |
| Brief | Chief architect to each of the four | The design's version, the parts to read and the rules to check |
| Finding | Each of the four to the record | The rule it broke, where in the design, its evidence, its level ([4.1](#41-levels)), why, and how to fix it |
| Draft | Chief architect to the named architect | One decision record ([4](#4-outputs)) |

- **Evidence:** each finding is marked "quoted", with the exact words from the design, or "worked out", with how the agent got there. Code checks that a quote is really in the design, and refuses a finding with no evidence.
- **Kept apart:** the four can't see each other's entries.
- **Same problem twice:** the chief architect merges the findings and keeps both reasons.
- **Different levels:** the higher one stands until the named architect decides.
- **Something they missed:** a reviewer or the named architect can add a finding once the draft is in. It counts like an agent's and carries the person's name. Breaking a must rule makes it high, and it can only make the suggested decision stricter.

### 2.3 Failures

| What goes wrong | What happens |
| --- | --- |
| An agent fails, runs out of time or uses the wrong format | It tries once more |
| It fails again | The review stops, and the named architect is told what's missing |
| An agent comes back with nothing | It counts as a failure, unless it says it checked and found no problems |

A review with a gap can never be signed, and nothing is guessed to fill one. Once the cause is fixed, the review carries on from the step that failed.

## 3. Skills

The first set is *proposed*:

| Agent | Skills |
| --- | --- |
| Chief architect | Plan a review, write a decision record |
| Enterprise architect | Check against principles, find what already exists |
| Domain architect | Check against standards, trace the data |
| Solution architect | Check requirements, compare options |
| Security architect | Map trust boundaries, find threats, check controls |

## 4. Outputs

The team produces one decision record for each design. Its parts are *proposed*:

| Part | What it holds |
| --- | --- |
| Open points | Findings still open, and where the architects disagree |
| Result | Approve, approve with conditions, or send back. A named architect can also reject it, which agents never suggest |
| Conditions | What has to be done, who owns it and by when |
| Findings | Each one's level, its evidence, the change it needs, and whether it's open, fixed or accepted |
| Trade-offs | The options looked at, and why this one was chosen |
| Versions | The design, the rules and the agents used |

### 4.1 Levels

| Level | When | Before signing |
| --- | --- | --- |
| High | It breaks a must rule, or puts sensitive data at risk | It's fixed, or a named architect accepts it until a set date |
| Medium | It breaks a should rule, with no sensitive data at risk | It can be signed with a condition and a date |
| Low | It's advice only | Nothing |

Each rule says whether it's a must or a should ([Architecture 5.1](architecture.md#51-rule-files)). The app won't let anyone sign while a high finding is open.

## 5. Jobs

The team has two jobs, with no new agents for the second:

- **Design review:** all five agents.
- **Threat modelling:** the security architect works up the threats it found into a full threat model.

A named architect starts a threat model from the design's Threats tab, once its review has finished. The agent gets the diagram, the data, its rules and its own open findings. It hands back the assets, the trust boundaries, the data flows, and each threat with what answers it, what's still needed and how to test it. Code checks that every quote is in the design and that no finding was left out, and works out each level.

The project team can read and download it. Signing locks it with the decision. One written after the decision is a record of its own.

The skill for this job isn't in the prompt for a design review, so that review runs exactly as it did when it was scored. Threat models themselves aren't scored yet, and the page says so.

## 6. Example

This story is made up. It follows an early draft of aml-agents that never existed, and shows every step:

1. **Intake:** the summary, diagram, data and systems are all there. The design sends customer data to an AI model that writes a short case summary.
2. **Hand out:** the chief architect gives each architect its part.
3. **Review:** the security and domain architects both find that the model is outside Australia. Each one marks it high, without seeing the other's answer.
4. **Join:** the chief architect merges the two into one finding, and drafts "send back".
5. **Send back:** the named architect agrees. The project team moves the summary to a model in Sydney, and sends in version 2.
6. **Second review:** version 2 goes through every step again. The finding is marked fixed, and no high ones are open.
7. **Sign:** the named architect signs version 2. Version 1 and its finding stay on the trail.

This is the merged finding, in the set format:

| Part | What it says |
| --- | --- |
| Rule | STD-001, Customer data stays in Australia (must) |
| Where | Section 4.2, Case summary step |
| Evidence | Quoted: "The case summary step sends the customer's name and payment details to a model hosted in the United States." |
| Level | High |
| Why | Names and payment details go to a model in another country |
| Fix | Use a model that runs in an Australian region |
