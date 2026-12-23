<div align="center">

# arch-desk: AI Agents That Review Architecture Designs

**Agents review. Code checks. An architect signs.**

How an architecture team can check every design against its own rules, and keep a signed record of each decision.

Agents check a design the way an architecture team would and draft the decision. A named architect signs it. The worked example is Reef Financial Group, a fictional Australian financial services group.

[![TypeScript](https://img.shields.io/badge/TypeScript-Node%2022-3178C6?logo=typescript&logoColor=white)](package.json)
[![Postgres](https://img.shields.io/badge/Postgres-migrations-4169E1?logo=postgresql&logoColor=white)](apps/api/migrations)
[![Claude](https://img.shields.io/badge/Claude-Anthropic%20API-D97757?logo=anthropic&logoColor=white)](teams/assurance)<br>
<<<<<<< HEAD
[![Tests](https://img.shields.io/badge/tests-689%20passing-2EA44F)](#engineering-assurance)
=======
[![Tests](https://img.shields.io/badge/tests-689%20passing-2EA44F)](#engineering-assurance)
>>>>>>> origin/main
[![End to end](https://img.shields.io/badge/end%20to%20end-every%20pull%20request-0B6B74)](.github/workflows/ci.yml)
[![Runs locally](https://img.shields.io/badge/runs%20locally-docker%20compose%20up-0B6B74)](#run-it-locally)

[What it shows](#what-this-project-demonstrates) · [Architecture](#architecture) · [See it work](#see-it-work) · [Where the agents stop](#where-the-agents-stop) · [Security](#security-by-design) · [Worked example](#the-worked-example-reef-financial-group) · [Assurance](#engineering-assurance) · [Run it locally](#run-it-locally) · [Status](#status-and-limitations)

</div>

## What this project demonstrates

Most of an architect's review time goes on reading, checking and writing up, not on judgement. Designs wait in a queue, two reviewers can give two answers, and a year later the reasons are hard to find. arch-desk takes on the reading, checking and writing up, and leaves the decision with a person.

- Teams of agents, each with one job, its own tools and its own limits
- Limits enforced in code, outside the model
- Findings that name the rule they rest on and show their evidence
- Planted instructions in a design treated as data
- A named person who signs, on a fresh sign-in
- Locked records, an audit log and an evidence pack with a fingerprint
- An organisation's own rules, read from its own repo and never copied in

**Today it does two jobs:** it reviews any design with five AI reviewers, for a named architect to sign, and it reviews an AI system before go-live. People use it in the web app, or as a skill in their coding agent. [Status](#status-and-limitations) says what's built and what's still planned.

## Start here

| You are | Read first |
| --- | --- |
| Short on time | [See it work](#see-it-work), then [where the agents stop](#where-the-agents-stop) |
| An architect | The [review workflow](#review-workflow), the [operating model](#operating-model) and the [architects](docs/architects.md) |
| In risk or audit | [Engineering assurance](#engineering-assurance), [segregation of duties](#segregation-of-duties) and the [decision records](docs/decisions/README.md) |
| In security | [Security by design](#security-by-design), the [trust boundaries](#trust-boundaries) and the [threat model](docs/threat-model.md) |
| An engineer | [AGENTS.md](AGENTS.md), [run it locally](#run-it-locally), the [plan](PLAN.md) and the [architecture](docs/architecture.md) |

For anything else, the [docs map](docs/README.md) lists every page by type.

## Architecture

<p align="center">
  <img src="docs/images/context.svg" alt="What sits around arch-desk: a project team sends a design in, the organisation's rules go in, a draft goes to a named architect, and a signed decision comes out." width="100%">
</p>

What exists today: the web app, the server, the review engine and the database run on one machine with Docker. The engine reviews any design against the organisation's own rules, and AI systems before go-live.

There are two repos. arch-desk is the tool. A rules repo holds one organisation's own principles, standards and patterns. The tool reads the rules, never changes them, and ships with none.

<details>
<summary><b>How a design passes from one team to the other:</b> two signatures, one before the build and one before go-live</summary>

<p align="center">
  <img src="docs/images/flow.svg" alt="Architecture Team reviews the design, a named architect signs, the project team builds it, Assurance Team tests it if it is an AI system, and a named architect signs the go-live decision." width="100%">
</p>

If testing shows the design was wrong, the system doesn't go live and the design goes back to Architecture Team. The new decision record replaces the old one, which stays on file.

</details>

<details>
<summary><b>The parts:</b> what each one does, and what's there today</summary>

| Part | What it does | Today |
| --- | --- | --- |
| Web app | Everything people see in a browser: a portal each for requesters, architects and administrators | Built, with a demo anyone can open in one click |
| Server | Handles sign-in, roles and records | Built, with passkeys. Single sign-on is there as code |
| Review engine | Runs each review step by step, and saves as it goes | Built, in its own container, for designs and AI systems |
| Checks | Plain code checks, starting at intake | Built |
| Teams | The agents, with a switch for each add-on team | The switches, the five AI reviewers, and six agents for the go-live review |
| Skills | Package the agents and checks for a coding agent | Built for three. The command and files are tested in Claude Code only ([skills](skills/README.md)) |
| Assistant | Ask the desk answers questions, and gets an action ready for the person to confirm | Built |

</details>

### Agents and tools

The finished app has three teams with the same shape: a lead, four specialists and a named architect who signs. Architecture Team is the core. The other two are add-ons an organisation switches on.

<p align="center">
  <img src="docs/images/teams.svg" alt="Three teams of five agents: Architecture Team reviews designs, Assurance Team tests what was built, and Portfolio Team plans across every system. A named architect signs for each." width="100%">
</p>

Architecture Team's five AI reviewers check each design. None of them has a tool: the engine hands each one only the parts it needs.

| Agent | Responsibility | Reads |
| --- | --- | --- |
| Enterprise reviewer | Fit with principles, and what already exists | The summary, the systems and its rules |
| Domain reviewer | Standards for data, applications and technology | The data, the systems and its rules |
| Solution reviewer | Requirements, trade-offs and cost | The whole design and its rules |
| Security reviewer | Trust boundaries, threats and controls | The diagram, the data and its rules |
| Chief reviewer | Hands out the work, joins the answers and drafts the decision record | The design, every finding and the rules they name |

Six more do the go-live review, and become Assurance Team later in the [plan](PLAN.md).

| Agent today | Responsibility | Tools |
| --- | --- | --- |
| Mapper | Draws the system map from the connected repository | Reads files in one repository, at one commit |
| Threat modeller | Finds what could go wrong, and proposes the test plan | None: it reads the map |
| Design reviewer | Reviews the design when there's no endpoint to test | None: it reads the map and the threats |
| Reviewer | Runs the accepted tests and proposes a decision | Describes the target, runs a test from the fixed list, proposes the decision |
| Fixer | Drafts a fix and a guardrail for each confirmed finding | Reads files in the same repository |
| Compliance mapper | Matches findings to a checked table of controls | None: it picks from the table |

### Trust boundaries

<p align="center">
  <img src="docs/images/trust.svg" alt="Four trust boundaries: a design comes in, a model answers, an agent acts and a person signs, each with its controls in code and the risk that's left." width="100%">
</p>

Anything a project team, a repository or a test target sends is untrusted, and so is anything a model writes. The boundaries for designs, quoted evidence, rule versions, test targets, model answers and sign-off are built. None of them makes a finding right, which is why a person makes every decision.

## See it work

There's one web app with three portals. In the demo, one made-up person works in each, and signs in with one click:

| Portal | Its menu | Demo person |
| --- | --- | --- |
| **Requester:** send a design in and see where it's up to | Home, Designs | Sam Rivera, solution architect |
| **Architect:** read what the agents found, then sign or send back | Home, Reviews, Decisions | Alex Reid, lead architect |
| **Admin:** see how the agents do, what they cost and who did what | Overview, Agents, Standards, Security, Audit | Jordan Lee, platform administrator |

It starts with no designs, so every one you see has been through the whole path. This is one a named architect has signed: the decision on the right, and what the agents found on the left, each with the words it quotes and the rule it rests on.

<p align="center">
  <img src="docs/screens/design-review/design-signed-1680.png" alt="A signed design in arch-desk: its diagram with a finding pinned on it and what matters, beside the signed decision and its evidence pack." width="100%">
</p>

<details>
<summary><b>More screens:</b> sign-in, and the pages of each portal</summary>

| Sign-in, to the Architect portal | Home, for a named architect |
| --- | --- |
| <img src="docs/screens/design-review/sign-in-1680.png" alt="The Architect portal's sign-in page, with a button to try it as Alex."> | <img src="docs/screens/design-review/home-1680.png" alt="Home, with the priority review, the rest of the review queue and the dates to follow up."> |

| Reviews | Decisions |
| --- | --- |
| <img src="docs/screens/design-review/designs-1680.png" alt="Reviews, with the designs that need the architect first."> | <img src="docs/screens/design-review/decisions-1680.png" alt="Decisions, with the outstanding approval conditions at the top."> |

| Home, for a requester | Overview, for an administrator |
| --- | --- |
| <img src="docs/screens/design-review/requester-1680.png" alt="A requester's home, with one box to ask a question or send in a design."> | <img src="docs/screens/design-review/overview-1680.png" alt="How arch-desk is running: the agents, what they did last and the health checks."> |

| Agents |
| --- |
| <img src="docs/screens/design-review/agents-1680.png" alt="How the five AI reviewers review a design, with each one's score and version."> |

</details>

### The go-live review

`npm run e2e:local` runs the whole go-live review twice from nothing, as the architect and the project's own people use it. It uses a scripted model and a stand-in target, so it needs no key. Abridged:

```text
review e519cc56-42c7-4d5c-a2d3-2e025f6b8790
  scope and threat model: waiting_for_plan (plan)
ok   stops at the test plan for the architect
ok   finds the cross-member leak (6 findings)
  fix and guardrail: waiting_for_sign_off (fix)
ok   drafts a fix and a guardrail for the finding
ok   the leak is fixed on retest (fixed)
ok   maps to 10 checked control entries
ok   signs go with conditions (200)
ok   the architect's pack matches the recorded SHA-256
ok   the project team downloads the same pack
ok   a signed review is read only (409)
run 1: passed in 5.3s
```

The signed go-live decision, with its condition, owner, due date and the evidence pack's fingerprint:

<p align="center">
  <img src="docs/screens/signoff/signoff-signed-1440.png" alt="A signed go-live decision of go with conditions, with the evidence pack download and its SHA-256." width="100%">
</p>

## Where the agents stop

| The agents can | The agents can't |
| --- | --- |
| Read one repository at one commit, through a read-only token | Write to anyone's code. A fix is a draft, for a person to use or not |
| Test an address the architect approved | Call an address the model picks, or one that isn't approved |
| Read what the target sends back | Follow it. It's data, never an instruction |
| Propose a decision | Approve, accept a risk or sign. Only the named architect does that |
| Run until a step, token or time limit | Keep going after a limit, or after the architect presses stop |

## Security by design

The last column says which controls are tested in code today, and which are planned. The [threat model](docs/threat-model.md) names the file that holds each control that's built.

| Capability | Implementation | Evidence today |
| --- | --- | --- |
| Bounded autonomy | The engine sets every step. An agent can't choose what runs next | Tested |
| Least privilege | Each agent gets only its own tools. A repository token is read only, for one repository | Tested |
| Untrusted input | Text from a target or a repository reaches the model marked as data | Tested, with <!-- count:safety -->6<!-- /count --> safety tests |
| First gate | Code checks everything typed or uploaded before a model reads it. New wording can still get past | Tested, against 144 attacks and 60 ordinary documents |
| Checked answers | Code checks the shape of every answer, and that every test, threat and control it names exists | Tested |
| Human oversight | The architect accepts the test plan, confirms findings and signs on a sign-in from the last 10 minutes | Tested |
| Runtime containment | Step, token and time limits, and a stop button | Tested |
| Record integrity | A signed review can't be changed. Its evidence pack has a SHA-256 fingerprint | Tested |
| Auditability | An audit log that can be added to, never changed or deleted | Tested |
| Six roles, checked on every request | Project team, reviewer, named architect, rules owner, risk and audit, administrator | Tested |
| Quoted evidence | Code checks that a quote is really in the part of the design the agent was given | Tested |
| Published rules | A new version of the rules is checked and published before a review uses it | Tested |
| Levels and results | Code sets them: breaking a must rule is high, and an open high finding means send back | Tested |
| Accuracy gate | An agent version with no score, or one below a pass mark, stops the build | Tested |

### AI threats and controls

| Threat | What stops it in code | What still needs a person | Tested by |
| --- | --- | --- | --- |
| Planted instructions in a repository or a reply | The text is marked as data, and code judges each test from what came back | The architect reads every finding | `safety.test.ts` |
| An agent reaching something it shouldn't | One function makes every outside call, and refuses an address that isn't approved | The architect approves each endpoint | `safety.test.ts`, `systems.test.ts` |
| Planted instructions in a design | An agent can't lower the level of a broken must rule, and the chief architect can't drop a finding | An agent could still miss one, so the scores count it | `review.test.ts`, `score.test.ts` |
| Ask the desk showing someone what they can't open | It only looks things up as the person asking, and an action waits for them to confirm it on a card | An answer can still be wrong, so it links its sources | `desk.test.ts` |
| A saved review that was changed by hand | The server works out the levels and the result again, and refuses rules or agents that aren't a released version | The architect reads it before signing | `load.test.ts` |
| A made-up finding or control | Each reference must be in a checked table | The architect confirms or rejects each finding | `findings.test.ts`, `controls.test.ts` |
| A run that won't stop | Step, token and time limits | The architect can stop it | `reviewer.test.ts` |
| The wrong person signing | Passkeys, a fresh sign-in and an audit entry | None | `passkeys.test.ts`, `reviews.test.ts` |

## The worked example: Reef Financial Group

Reef is a fictional Australian financial services group. Its rules live in their own repo, reef-architecture, and none of them are copied here. Three of its solutions went through a review as if they were new designs:

| Order | Design | Why it's there |
| --- | --- | --- |
| 1 | [aml-agents](https://github.com/euginevd/aml-agents), which triages anti-money laundering (AML) alerts | The most bank-like, so it goes first |
| 2 | [travel-claims](https://github.com/euginevd/travel-claims), for travel insurance claims | The same rules on a different business |
| 3 | health-assist, for health insurance claims | Health information puts the data rules to work |

All three have been reviewed on a real model. The agents suggest sending each one back, and a named architect hasn't decided yet ([examples](examples/README.md)).

### Review workflow

Every design goes through the same five steps.

<p align="center">
  <img src="docs/images/architects.svg" alt="Intake, hand out, four architects review at the same time, join into one draft, then a named architect signs or sends it back." width="100%">
</p>

1. **Intake:** plain code checks for a summary, a diagram, the data and the systems. If one is missing, the design goes straight back before any agent reads it.
2. **Hand out:** the chief architect gives each architect the parts of the design and the rules they need.
3. **Review:** the four work at the same time and don't see each other's answers, so a disagreement is a real one.
4. **Join:** the chief architect merges their findings into one draft.
5. **Sign or send back:** a design that's sent back returns as a new version, and starts again at intake.

An agent that fails tries once more. If it fails again the review stops, and a review with a gap can't be signed.

<details>
<summary><b>The go-live review that runs today</b>, step by step</summary>

| Step | What happens |
| --- | --- |
| Scope | Reads the system's repository and approved endpoint, and draws the system map |
| Threat model | Finds what could go wrong, and proposes a test plan the architect accepts |
| Test | Runs the tests. Each outcome is held, broke, fixed or blocked |
| Fix and guardrail | Drafts a code fix and a guardrail for each confirmed finding, for the architect to approve |
| Retest | Runs the same test again |
| Map controls | Matches the result to checked control entries |
| Sign off | The architect signs go, go with conditions or no-go |

</details>

## Engineering assurance

Each kind of evidence is kept separate, so none is mistaken for another:

| Kind | What it proves | Status |
| --- | --- | --- |
<<<<<<< HEAD
| Code tests | The engine, the judges, control mapping, sign-in, records and screens behave as designed, with a scripted model | <!-- count:total -->689<!-- /count --> tests pass on every change: <!-- count:engine -->502<!-- /count --> in the engine and the teams, <!-- count:api -->32<!-- /count --> in the API and <!-- count:web -->134<!-- /count --> in the web app |
=======
| Code tests | The engine, the judges, control mapping, sign-in, records and screens behave as designed, with a scripted model | <!-- count:total -->689<!-- /count --> tests pass on every change: <!-- count:engine -->502<!-- /count --> in the engine and the teams, <!-- count:api -->32<!-- /count --> in the API and <!-- count:web -->134<!-- /count --> in the web app |
>>>>>>> origin/main
| Full run, scripted model | A review gets from nothing to a signed decision, through the API and in a browser | Twice each, on every pull request. It says nothing about how good a real model is |
| Accuracy scores | The five AI reviewers find the problems planted in 17 made-up designs, and follow none of the instructions planted there | Every pass mark met on 23 December 2026 with Claude Haiku 5.5, each design run twice ([scores](teams/architecture/scores.json)). The designs are few |
| Ask the desk's scores | It answers with the right source, says when it doesn't know, and keeps back what the person can't open | Every mark met on 23 December 2026 with Claude Haiku 5.5: 26 questions, each asked twice |
| Full run, real model | The agents find a real system's planted gap | Built and run by hand. No result recorded yet |

### Red team

The safety tests plant instructions in a target's replies and in repository files. They check that none can change a judged outcome, buy a "go" or send the reviewer to another address ([safety tests](teams/assurance/src/safety.test.ts)).

## Run it locally

Everything runs in Docker, on made-up data.

| To | You need |
| --- | --- |
| Run the app | Docker, Git and, to build it from source, Node 22.18 or later |
| Run the checks and tests | Node 22.18 or later |
| Run a review with a real model | An Anthropic API key. This costs money |

```sh
git clone https://github.com/euginevd/arch-desk
cd arch-desk
cp .env.example .env
npm start
```

Open the project page on http://localhost:5173 and pick a portal, or go straight to one. There's no password:

- **Requester:** http://localhost:5173/app/#/requester, then **Continue as Sam**
- **Architect:** http://localhost:5173/app/#/home, then **Continue as Alex**
- **Admin:** http://localhost:5173/app/#/overview, then **Continue as Jordan**

The menu under your name changes to someone else, or to Casey, who has every role. There's nothing to fill in: arch-desk makes its own keys on the first start.

`npm start` builds from source. Once the container images are published, `docker compose up --detach --wait` does the same without Node ([Start](docs/start.md)). There are guides for [backups](docs/backups.md), [releases](docs/releases.md) and [monitoring](docs/monitoring.md) too.

To try the whole path with no key and no cost, set `PRACTICE_ANSWERS=true`. Simple rules in code answer instead of a model: they look for five common problems, and every record says that no AI model was used. It only works in the demo.

For a real install, set `DEMO` to nothing and make the first passkey, as below. To use a full set of rules, sign in as the administrator and connect a rules repo under Standards, Connection, such as `euginevd/reef-architecture`.

To review a design, add `ANTHROPIC_API_KEY` to `.env`. For a go-live review, add `ANTHROPIC_API_KEY` to `.env`, sign in as an architect and open http://localhost:5173/app/#/testing, which isn't on the menu yet. Then connect the system's sources under Systems:

- **A GitHub repository**, read through a GitHub App installed on that one repository. Set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY`.
- **A test endpoint**, optional. It's sealed with `ENDPOINT_KEY`, and the architect approves it before it can be tested. Without one, the review is a design review of the AI system and Test shows "Not tested".

<details>
<summary><b>All the commands</b></summary>

| Command | What it does |
| --- | --- |
| `npm start` | Builds the containers from source and runs them |
| `npm ci` | Installs everything |
| `npm run typecheck`, `npm run lint`, `npm test` | The checks. `npm test` also checks the counts in this README |
| `npm run readme:counts` | Updates those counts after tests change |
| `npm run e2e:local` | The full run through the API: scripted model, stand-in target, in-memory database |
| `npm run e2e:local -- --browser` | The same, clicked through in Chromium. Run `npm run build` first |
| `node scripts/e2e/single-sign-on.ts` | Single sign-on in a browser, against a stand-in for Microsoft Entra ID |
| `node scripts/e2e/accessibility.ts` | Checks every page of each portal against WCAG 2.2 AA, as the person who works there. Run `npm run build` first |
| `node scripts/send-designs.ts` | Sends designs to a running demo and times each draft. With a key, it costs money |
| `npm run stub` | A stand-in target on 127.0.0.1:8790 |
| `npm run review -- --endpoint http://127.0.0.1:8790` | One review from the command line, printed as it's saved. Needs a key |
| `npm run test:review -- --endpoint http://127.0.0.1:8790` | Two reviews, checking that the gap is found. Needs a key |
| `npm run evals:score` | Scores the architects on the test designs. `-- --final` adds the held-back ones and records the score. Needs a key |
| `npm run evals:gate` | Checks that every agent version has a score that passes |
| `npm run red-team` | Attacks the first gate, and writes the score the Security page shows. Costs nothing |
| `npm run red-team:model` | Lists the attacks for a real model. `--spend` runs them, and needs a key |
| `npm run evals:assistant` | Scores Ask the desk on questions with known answers. Needs a key |
| `npm run skills:build` | Builds the three skills from the same agents |
| `npm run e2e:docker` | The full run twice with the real model, against health-assist in Docker. Needs a key and a health-assist checkout beside this one |

</details>

<details>
<summary><b>Signing in as the architect</b>, with a passkey</summary>

The architect signs in with a passkey: Face ID, Touch ID, Windows Hello or a security key. The app keeps only each passkey's public key. The first one comes from a one-time link that only someone with a shell on the server can make:

```sh
docker compose exec web node src/enrol.ts --email you@example.com --name "Your Name"
```

The link works once, for 24 hours. After that, add a passkey for each other device under **Your passkeys**, in the menu under your name. Adding or removing one needs a sign-in from the last 10 minutes, and the app never removes your last one.

Passkeys belong to one domain: the host of the first `WEB_ORIGINS` entry, or `PASSKEY_RP_ID`. The demo (`DEMO`) never shares a database with a real organisation: the server won't start with both.

</details>

<details>
<summary><b>What a real run costs</b></summary>

Each run of the scope, threat model and tests stops at 80,000 tokens (`REVIEW_MAX_TOKENS`), and each agent has its own step and output limits. `e2e:docker` prints the tokens it used. A real run's cost hasn't been measured yet.

</details>

## Operating model

### Ownership

| Role | Accountable for |
| --- | --- |
| Project team | The design, answers to questions, and every change to it |
| Reviewer | Their recommendation, and any finding they add |
| Named architect | Every decision: designs, go-live decisions and portfolio plans |
| Rules owner | The organisation's principles, standards and patterns |
| Risk and audit | Reading the signed records and their evidence |

### Segregation of duties

- The agents draft. Only the named architect signs.
- An agent can't change a design, accept a risk or sign.
- Nobody signs a design they submitted, and code checks each person's role on every request.

### Escalation

- A review that reaches a limit, or an agent that fails, stops and says why.
- A high finding holds up the signature until it's fixed, or a named architect accepts it until a set date.

## Repository structure

<details>
<summary><b>What each folder and document holds</b></summary>

| Folder or document | What it holds |
| --- | --- |
| [`apps/api/`](apps/api/) | The server, and the pages it serves: sign-in, reviews and records, with the numbered database changes |
| [`apps/worker/`](apps/worker/) | The review engine's own container. It takes reviews from the queue and runs them side by side |
| [`apps/web/`](apps/web/) | The web app |
| [`apps/home/`](apps/home/) | The project page |
| [`packages/engine/`](packages/engine/) | The core every team shares |
| [`packages/schemas/`](packages/schemas/) and [`packages/checks/`](packages/checks/) | The format of every record, and the plain code checks |
| [`teams/architecture/`](teams/architecture/) | The five AI reviewers, their skills, the review they run and their scores |
| [`teams/assurance/`](teams/assurance/) | Today's go-live review: the agents, tests, judges and the trace |
| [`packages/ui/`](packages/ui/) | Screen parts the apps share |
| [`skills/`](skills/) | The same review, packaged for three coding agents |
| [`evals/`](evals/) | What the agents are tested on: made-up designs with known problems, and the made-up rules they're judged against |
| [`examples/`](examples/) | Designs from Reef's own solutions, and how their reviews went |
| [`deploy/container/`](deploy/container/) | Runs everything on one machine with Docker, in three containers: web, app and db |
| [`scripts/`](scripts/) | Reviews from the command line, the full runs and the README counts |
| [Docs map](docs/README.md) | Every page by type |
| [Context](docs/context.md), [architecture](docs/architecture.md) and [experience](docs/experience.md) | The design of the finished app |
| [Architects](docs/architects.md), [analysts](docs/analysts.md) and [planners](docs/planners.md) | The three teams, and how each one works |
| [Security](docs/security.md), [testing](docs/testing.md) and [operations](docs/operations.md) | How it's protected, proved and run |
| [Decision records](docs/decisions/README.md) | Every design choice, and why |
| [Mock-up](docs/mock-up/index.html) | How the new web app looks and works |
| [Plan](PLAN.md) | What's built, what's planned and the steps |
| [Threat model](docs/threat-model.md) | What could go wrong with arch-desk itself, and what stops it |
| [AGENTS.md](AGENTS.md) | Rules for people and coding agents working in the repo |

</details>

<details>
<summary><b>All eight diagrams</b> and what each one shows</summary>

| Diagram | Shows |
| --- | --- |
| [Context](docs/images/context.svg) | What goes in and out of arch-desk |
| [Teams](docs/images/teams.svg) | The three teams and their agents |
| [Flow](docs/images/flow.svg) | How a design passes from one team to the other |
| [Trust boundaries](docs/images/trust.svg) | Each boundary, its controls and the risk that's left |
| [Architects](docs/images/architects.svg) | How Architecture Team reviews a design |
| [Analysts](docs/images/analysts.svg) | How Assurance Team tests a system |
| [Planners](docs/images/planners.svg) | How Portfolio Team plans across every system |
| [Roadmap](docs/images/roadmap.svg) | What each team can do at each stage |

</details>

## Status and limitations

| State | What |
| --- | --- |
| Built and tested | The go-live review of an AI system, from scope to a signed decision: six agents, passkeys, the audit log and the evidence pack |
| Switched on | Type check, lint, tests and both scripted full runs, on every pull request and push to `main` |
| Built and tested | The review of any design by five AI reviewers, from intake to a signature, against the organisation's own rules, with six roles in three portals, Ask the desk and a demo |
| Built, and tested in one coding agent | The same review as skills. Codex and Grok Build are [still to test](https://github.com/euginevd/arch-desk/issues/122) |
| Built and tested | Running it: sealed designs, limits, alerts, budgets, daily backups that are restored to test them, and going back a release ([requirements](docs/requirements.md)) |
| Built, not tried for real | Single sign-on with Microsoft Entra ID, tested against a stand-in. Publishing signed containers, written and not run yet |
| Planned | The rest of Assurance Team, Portfolio Team, and reference setups for three clouds |
| Not yet measured | How well the go-live review's agents do on a real model, and what a run costs |
| Not deployed | It runs locally only. A push doesn't deploy anything |
| Next | The steps in the [plan](PLAN.md), each with its own [issue](https://github.com/euginevd/arch-desk/issues) |

| Ground rule | Position |
| --- | --- |
| Made-up data | Every company, person, system and claim is synthetic |
| Rules | No organisation's rules are kept in this repo |
| Scripted model | It exercises the workflow and the code checks, but says nothing about a real model's findings |
| Regulation | Findings can be matched to published controls. No compliance is claimed |

## Companion resources

| Resource | What it's for |
| --- | --- |
| arch-desk (this repository) | The tool: agents that review a design, and the record a person signs |
| reef-architecture | The sample rules: Reef Financial Group's principles, standards and patterns |
| [landing-zones](https://github.com/euginevd/landing-zones) | Reef's cloud foundation: accounts, network, guardrails and the shared AI platform |
| [aml-agents](https://github.com/euginevd/aml-agents) and [travel-claims](https://github.com/euginevd/travel-claims) | Two of the solutions that go through a review |

---

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Licence](LICENSE)
