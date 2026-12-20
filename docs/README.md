# Docs map

Every document and screen set in this repo, by type.

## Plan and rules

| Page | What it holds |
| --- | --- |
| [PLAN.md](../PLAN.md) | The goal, the research, the method, the teams, the trace format, the milestones and the risks. It wins where other pages disagree |
| [CLAUDE.md](../CLAUDE.md) | Words to use and working rules for coding agents |
| [Issues and milestones](https://github.com/euginevd/arch-desk/milestones) | All pending work. Each issue has a "Done when" line |

## Security

| Page | What it holds |
| --- | --- |
| [The reviewer's threat model](threat-model.md) | What could go wrong with the reviewer itself, and the control and file that stop each one |
| [Safety tests](../packages/review/src/safety.test.ts) | Planted instructions in the target's replies and repository files that must not change an outcome |

## Screens

Screenshots of the desk and the customer console at each step, mostly at 1366, 1440 and 1680 pixels wide.

| Folder | Shows |
| --- | --- |
| [sign-in](screens/sign-in/) | Passkey sign-in, enrolment and Settings |
| [system-map](screens/system-map/) | The system map the scope step draws, and its corrections |
| [threat-model](screens/threat-model/) | The proposed test plan and the finished threat model |
| [review-page](screens/review-page/) | The review page, live and finished, and the reviews list |
| [review-fit](screens/review-fit/) | The timeline and findings layout |
| [findings](screens/findings/) | Findings with their evidence, and the customer's risk and actions views |
| [fixes](screens/fixes/) | Drafted fixes and guardrails |
| [retest](screens/retest/) | Retest outcomes |
| [controls](screens/controls/) | The control mapping |
| [signoff](screens/signoff/) | The sign-off form, the signed decision and the evidence pack |

## Workflows

| Workflow | What it runs |
| --- | --- |
| [ci.yml](../.github/workflows/ci.yml) | Type check, lint, tests and the scripted end-to-end runs, on every pull request and push to `main` |
| [review.yml](../.github/workflows/review.yml) | The end-to-end run with the real model and health-assist, by hand |
