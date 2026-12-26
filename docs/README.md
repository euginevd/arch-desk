# Docs map

Every document and screen set in this repo, by type.

## Plan and rules

| Page | What it holds |
| --- | --- |
| [PLAN.md](../PLAN.md) | What's built today, what's planned and the steps |
| [AGENTS.md](../AGENTS.md) | Rules for people and coding agents |
| [Issues](https://github.com/euginevd/arch-desk/issues) | All pending work. Each step's issue has a "Done when" line |

## The design

One page for each part of the finished app. The [README](../README.md#status-and-limitations) says what's built today.

| Page | What it holds |
| --- | --- |
| [Journey](journey/README.md) | arch-desk as a new project at Reef, from the first idea to switching it off, with Reef's forms filled in |
| [Context](context.md) | What arch-desk is for, what's in and out, and where it sits |
| [Roadmap](roadmap.md) | The three stages, and what each team can do in them |
| [Architecture](architecture.md) | The agents, the parts, the records, the rules, the models and where it runs |
| [Experience](experience.md) | How people use it, screen by screen, and in a coding agent |
| [Features](features.md) | Every feature that can be switched on or off, and how |
| [Early architecture check](requests.md) | What to reuse, which rules apply and who approves a request, before a project starts |
| [Lifecycle](lifecycle.md) | What people do from approved money to a system switched off |
| [AI reviewers](ai-reviewers.md) | The five that review designs |
| [AI testing](analysts.md) | The two that give an AI system a light first test |
| [Planners](planners.md) | The two that plan across every system |
| [Security](security.md) | How arch-desk protects itself and the designs it holds |
| [Testing](testing.md) | How we prove the agents get it right |
| [Input coverage](input-coverage.md) | Every way words or files get in, which AI reads them, and how each is tested |
| [Operations](operations.md) | How it's run once it's live |
| [Single sign-on](single-sign-on.md) | How to set up work logins with Microsoft Entra ID, and how they behave |
| [Requirements](requirements.md) | Each requirement in Architecture 8, and what was measured |
| [Email](email.md) | Who gets an email and when, and how to connect a mail server |
| [Monitoring](monitoring.md) | What's watched, each alert's rule and what to do when it fires |
| [Decisions](decisions/README.md) | Each choice and why |
| [Mock-up](mock-up/index.html) | How the web app looks and works. Open the file in a browser |

## Run it

| Page | What it holds |
| --- | --- |
| [Start](start.md) | From nothing to signed in, with one command |
| [Backups](backups.md) | What's backed up by itself, and how to restore it |
| [Releases](releases.md) | Upgrading, going back, holding an agent at an earlier version, and publishing |
| [A bad agent version](incidents/bad-agent-version.md) | Stop it, and list every record it worked on |
| [A leak or a break-in](incidents/leak-or-break-in.md) | Close access, keep the evidence and tell people |
| [A failed restore](incidents/failed-restore.md) | What each error means, and what to try next |

## Security today

| Page | What it holds |
| --- | --- |
| [The reviewer's threat model](threat-model.md) | What could go wrong with the reviewer itself, and the control and file that stop each one |
| [Safety tests](../packages/assurance/src/safety.test.ts) | Planted instructions in the target's replies and repository files that must not change an outcome |

## Screens

Screenshots of the web app at 1680 pixels wide:

| Folder | Shows |
| --- | --- |
| [design-review](screens/design-review/) | The three portals and a design's review |
| [go-live](screens/go-live/) | The go-live pages, for the reviewer and for the project team |

The rest are the first version of the go-live review, before it started from a signed design. Those pages are gone.

| Folder | Shows |
| --- | --- |
| [sign-in](screens/sign-in/) | Passkey sign-in, enrolment and Settings |
| [system-map](screens/system-map/) | The system map the scope step draws, and its corrections |
| [threat-model](screens/threat-model/) | The proposed test plan and the finished threat model |
| [review-page](screens/review-page/) | The review page, live and finished, and the reviews list |
| [review-fit](screens/review-fit/) | The timeline and findings layout |
| [findings](screens/findings/) | Findings with their evidence, and the project's own risk and actions views |
| [fixes](screens/fixes/) | Drafted fixes and guardrails |
| [retest](screens/retest/) | Retest outcomes |
| [controls](screens/controls/) | The control mapping |
| [signoff](screens/signoff/) | The sign-off form, the signed decision and the evidence pack |

## Workflows

| Workflow | What it runs |
| --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | Type check, lint, tests and the scripted end-to-end runs, on every pull request and push to `main` |
| [publish.yml](../.github/workflows/publish.yml) | Builds, scans, signs and publishes the images, when a version tag is pushed or by hand |
