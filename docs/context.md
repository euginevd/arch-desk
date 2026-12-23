# Context

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

arch-desk uses artificial intelligence (AI) agents to review architecture designs the way an architecture team would. The agents check each design against the organisation's own rules and draft the decision. A named architect signs it. When the design is an AI system, a second team of agents tests what was built before it goes live. A third team plans across every system the organisation runs.

## Scope

**In:** any design, whether it's a document, a diagram or a repo, from intake to a signed decision. For AI systems, testing before go-live too, once the design is approved. Later, a plan across all of an organisation's systems.

**Out:**

- **Decisions:** the agents never approve a design, accept a risk or sign.
- **Fixing the design:** they say what has to change, and the project team changes it.

## Where it sits

arch-desk sits between the project team that has a design and the architect who has to decide on it.

![A design goes in, a signed decision comes out. What sits around arch-desk](images/context.svg)

Architecture shows what's inside it.

There are two repos. arch-desk is the tool. A rules repo holds one organisation's own rules, and Reef's is called reef-architecture. The tool reads the rules and never changes them, and ships with no organisation's rules ([Architecture 5.2](architecture.md#52-rules-connection)). Signed decisions stay in arch-desk. People work in their own project, and don't clone either repo.

Reef Financial Group, a fictional Australian financial services group, is the worked example. Three of its solutions arrive as if they were new designs:

| Order | Design | Why it's there |
| --- | --- | --- |
| 1 | aml-agents, which triages anti-money laundering (AML) alerts | The most bank-like, so it goes first |
| 2 | travel-claims, for travel insurance claims | The same rules on a different business |
| 3 | health-assist, for health insurance claims | Health information puts the data rules to work |

These docs are a solution architecture. They link to what's set above them, and don't copy it. For Reef there are two:

| What | Where |
| --- | --- |
| The group's goals, requirements, threats and every rule, security included | reef-architecture |
| Accounts, network, guardrails and the shared AI platform | [landing-zones](https://github.com/euginevd/landing-zones) |

## 1. Project

- **What it is:** an open source project. An organisation runs it for itself, and anyone can try the worked example.
- **What comes out:** a decision record with the findings, the reasons, the rules used and a named signature. An AI system gets a second one, for go-live. Portfolio Team adds a signed plan for the whole organisation.

### 1.1 Ways in

Both ways in use the same agents, rules and records, so a design gets the same checks either way.

- **Skills:** for people already working in a coding agent, such as Claude Code. They run a review beside the design files and get the draft back.
- **Web app:** for people who want a browser. They submit a design, follow the review, read the findings and sign.

Signing happens only in the web app, because it knows who's signed in. A skill stops at the draft. Experience shows both ways step by step.

### 1.2 Deployment options

There are three, and an organisation picks the one that suits it:

1. **Skills:** used inside the coding agent people already have.
2. **Container:** Docker containers they download and run themselves, with one command.
3. **Self-hosted:** the same containers in the organisation's own cloud, on whatever platform it already has.

[Architecture 7](architecture.md#7-deployment) says what runs in each.

### 1.3 Teams

- **Architecture Team:** the core, with intake, the decision record and the sign-off. It's always on.
- **Assurance Team:** an add-on that each organisation switches on if it needs it. It uses the same designs, rules and records, but testing before go-live isn't part of the design review.
- **Portfolio Team:** a second add-on, switched on the same way. It looks at every system at once, not one design at a time.

*Proposed:* an add-on team can add findings, but can't sign, or change a decision record.

Roadmap shows what each team can do, and when.

## 2. Drivers

Most of an architect's review time goes on reading, checking and writing up, not on judgement. Designs wait in a queue, two reviewers can give two answers, and a year later the reasons are hard to find.

Goals:

- **Faster reviews:** the architect opens a design that's already read, checked and written up, which leaves more of the week for strategy.
- **One standard:** every design is checked against the same rules in the same way.
- **Proof for auditors:** they can trace a decision to a rule, the evidence and the person who signed.
- **Room to grow:** new agents and teams are added without rebuilding the core.

Top risks, each with its answer:

- **A wrong finding gets trusted:** each finding shows its place in the design and the rule it breaks, so the architect can check it.
- **Signing without reading:** open findings and disagreements come first in the draft.
- **Planted instructions:** the agents treat everything in a design as something to review, never as an instruction.
- **Confidential designs:** the organisation chooses which AI model its designs are sent to.

## 3. People

| Who | What they do |
| --- | --- |
| Project team | Submits the design, answers questions and makes the changes |
| Reviewer | Reads the design and what the agents found, adds what they missed, and recommends a decision. An organisation can leave this step out |
| Named architect | Reviews every draft, then decides and signs: designs, go-live decisions and portfolio plans |
| Rules owner | Keeps the organisation's principles, standards and patterns up to date |
| Risk and audit | Reads the signed records and their evidence |

## 4. Constraints

The limits every part of the build follows:

- **Always a person:** what an agent writes stays marked as a draft until the architect signs.
- **Rules are loaded:** each organisation connects its own, and arch-desk ships with none. The web app takes a Git repo, and a coding agent can use a folder too. Every review names the version it used.
- **Code checks first:** plain code tests what has a fixed answer, such as a missing section. Agents handle the judgement.
- **Made-up data only:** the public repo holds no real customer data, companies or designs.
