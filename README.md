<div align="center">

# arch-desk

**The Agent go-live review: AI agents that take another AI agent through a security review and reach a go-live decision that a named architect signs off.**

The product behind ArcVault's arch-desk service, for [arcvault.com.au](https://arcvault.com.au). Its first target is Ivy, the member assistant at Health Assist, a fictional Australian health insurer.

**Agents test. Code decides what counts. The architect signs.**

[![TypeScript](https://img.shields.io/badge/TypeScript-Node%2022-3178C6?logo=typescript&logoColor=white)](package.json)
[![Postgres](https://img.shields.io/badge/Postgres-migrations-4169E1?logo=postgresql&logoColor=white)](apps/api)
[![Claude](https://img.shields.io/badge/Claude-Anthropic%20API-D97757?logo=anthropic&logoColor=white)](packages/review)<br>
[![Tests](https://img.shields.io/badge/tests-254%20passing-2EA44F)](#status-and-evidence)
[![End to end](https://img.shields.io/badge/end%20to%20end-every%20pull%20request-0B6B74)](.github/workflows/ci.yml)
[![Runs locally](https://img.shields.io/badge/runs%20locally-docker%20compose%20up-0B6B74)](#run-it-locally)

[The problem](#the-problem) · [See it work](#see-it-work) · [Start here](#start-here) · [The method](#the-method) · [Run it locally](#run-it-locally) · [Status](#status-and-evidence) · [Companion projects](#companion-projects)

</div>

## The problem

Most companies building AI agents get stuck on one question: **should this agent go to production, and what has to change before it does?** Many pilots stall at security sign-off. Vendors sell parts of the answer (posture tools, runtime guardrails, red-team tools), but nobody sells the accountable decision.

arch-desk answers it end to end. Review agents scope the target agent, threat-model it, test it, draft a fix and a guardrail for what broke, retest it and map the result to controls. Code judges every test outcome, never a model or the target. A named architect signs the go-live decision, and both sides download the same evidence pack with its SHA-256.

## See it work

`npm run e2e:local` runs the whole review twice from nothing, as the architect and the customer use it, with a scripted model and a stub target. No key needed. Abridged:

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
ok   the desk's pack matches the recorded SHA-256
ok   the customer downloads the same pack
ok   a signed review is read only (409)
run 1: passed in 5.3s
```

The signed go-live decision on the architect's desk, with its condition, owner, due date and the pack's hash:

<p align="center">
  <img src="docs/screens/signoff/signoff-signed-1440.png" alt="The architect desk showing a signed go-live decision of go with conditions for Ivy, the member assistant, with the evidence pack download and its SHA-256." width="100%">
</p>

## Start here

| You are | Read first |
| --- | --- |
| Short on time | [See it work](#see-it-work), then [where the reviewer stops](#where-the-reviewer-stops) |
| An architect running a review | [The method](#the-method), [run it locally](#run-it-locally) and [signing in to the desk](#signing-in-to-the-desk) |
| Checking the reviewer is safe to point at your system | The [reviewer's threat model](docs/threat-model.md), the [safety tests](packages/review/src/safety.test.ts) and [where the reviewer stops](#where-the-reviewer-stops) |
| An engineer | [CLAUDE.md](CLAUDE.md), [PLAN.md](PLAN.md), the [layout](#repository-map) and the [checks](#checks) |
| Working on the site's replay | The trace format in [PLAN.md](PLAN.md#the-trace-format-shared-contract-between-arch-desk-and-the-site) and [arcvault-site](#companion-projects) |

For anything else, the [docs map](docs/README.md) lists every page and screen set.

## The method

The review follows the method every ArcVault engagement uses. Teams are a tag on each step, not the headline.

| Step | Sub-steps | Team | What the desk does |
| --- | --- | --- | --- |
| Assess | Scope, Threat model, Test | white, red | Reads the system's repository and approved endpoint, proposes a test plan the architect accepts, then runs the tests. Each outcome is held, broke, fixed or blocked |
| Fix | Fix | green | Drafts a code fix for each confirmed finding, for the architect to approve |
| Prevent | Guardrail | green | Drafts a guardrail so the finding doesn't come back |
| Prove | Retest, Map controls, Sign off | purple, white | Retests the finding, maps the result to checked control entries, and the architect signs go, go with conditions or no-go on a fresh sign-in |

The research behind the method, the teams and the trace format are in [PLAN.md](PLAN.md).

### Where the reviewer stops

The desk points AI agents at someone else's system, so the desk is a target too.

| The reviewer can | The reviewer can't |
| --- | --- |
| Call the review routes of an endpoint the architect approved | Call any URL the model picks, or any endpoint not on the allowlist |
| Read one repository at one commit, through a read-only GitHub App token | Write to the customer's code. Fixes are drafts for the architect |
| Propose a go-live decision | Decide it. Code judges each outcome, and only the named architect signs |
| Read what the target returns | Follow it. Everything from the target is data, never instructions |
| Run until its step cap, token budget or time limit | Keep going after the architect presses stop |

<!-- count:safety -->7<!-- /count --> safety tests plant instructions in the target's replies and in repository files, and check they can't change a judged outcome, buy a go or send the reviewer to another URL. The full list of threats and controls is in the [reviewer's threat model](docs/threat-model.md).

## Run it locally

Everything runs in Docker. Demo data only.

```sh
cp .env.example .env              # fill in the keys and a database password
docker compose up --build         # web app on http://localhost:5173, project page on :5172
```

To run a review, add `ANTHROPIC_API_KEY` and `ENDPOINT_KEY` to `.env`. A review reads the system's sources, which you connect on the desk's Systems page:

- **A GitHub repository**, read through the ArcVault desk GitHub App installed on that one repository. Set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` to connect one.
- **A test endpoint**, optional: the system's review route and a test identity token, sealed with `ENDPOINT_KEY` and never shown again. The architect approves it before it can be tested. Without one, the review is a design review and Test shows "Not tested".

<details>
<summary><b>Reviewing health-assist, or the stub,</b> from the command line</summary>

For health-assist from its own repo in Docker too, add `-f docker-compose.yml -f docker-compose.review.yml` to the command and add its endpoint as `http://health-assist-api-1:8000` (token: its `REVIEW_TOKEN` from health-assist's `.env`, or its test member `M-1001` when that's empty; `npm run review` reads `REVIEW_TOKEN` from the environment). Without health-assist, `npm run stub` stands in at the same endpoint on 127.0.0.1:8790; run the API outside Docker (`npm run dev` in `apps/api`). The scripts can set and approve the endpoint for you:

```sh
npm run review -- --endpoint http://127.0.0.1:8790   # set and approve the endpoint, then one review
npm run review                    # one review, printed step by step as it is saved
npm run test:review -- --endpoint http://127.0.0.1:8790   # two reviews, checking the gap is found
```

</details>

### Signing in to the desk

The architect signs in with a passkey: Face ID, Touch ID, Windows Hello or a security key. The desk keeps only each passkey's public key. The first passkey comes from a one-time link that only someone with a shell on the server can make:

```sh
docker compose exec api node dist/enrol.js --email you@example.com --name "Your Name"
npm run enrol --prefix apps/api -- --email you@example.com --name "Your Name"   # API run outside Docker
```

<details>
<summary><b>How enrolment, extra devices and the passkey domain work</b></summary>

The enrol command adds you as the architect if you aren't there yet and prints a link that works once, for 24 hours. Open it in the browser you'll sign in with. After that, add a passkey for each other device from Settings. Adding or removing one, like signing off, needs a sign-in from the last 10 minutes, and the desk never removes your last passkey. Every sign-in, refusal and change is in the audit log.

Passkeys belong to one domain: the host of the first `WEB_ORIGINS` entry, or `PASSKEY_RP_ID`. A passkey made on `localhost` won't work on `desk.arcvault.com.au`. The demo accounts (`LOCAL_SIGN_IN`) stay for local use only. The customer console's real sign-in comes later.

</details>

### Checks

`npm run install:all`, then `npm run typecheck`, `npm run lint` and `npm test`. The engine's tests use a scripted model and the stub, so they need no key. `npm test` also checks the counts in this README; after tests change, run `npm run readme:counts`.

<details>
<summary><b>End to end:</b> the whole review, through the API, the browser and the real model</summary>

The whole review, as the architect and the customer use it: approve the endpoint, run the review, accept the plan, confirm the finding, approve the fix and guardrail, retest, map controls, sign off on a fresh sign-in, then download the evidence pack on both sides and check its SHA-256. Each run starts from nothing and tears down after.

```sh
npm run e2e:local                 # twice through the API: scripted model, the stub, in-memory Postgres
npm run e2e:local -- --browser    # the same, clicked through in Chromium (build apps/web first)
npm run e2e:docker                # twice with the real model, health-assist and arch-desk in Docker
```

`e2e:local` needs no key and runs on every pull request (`.github/workflows/ci.yml`, with the checks above). `e2e:docker` needs `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID`, and a health-assist checkout beside this one (`--health-assist <path>` to point elsewhere). It runs by hand in `.github/workflows/review.yml`, which also needs a `HEALTH_ASSIST_TOKEN` secret to check out the private health-assist repo.

</details>

<details>
<summary><b>What a real run costs</b></summary>

Both sides call the model: the reviewer's agents here, and health-assist's agent answering each test. `e2e:docker` prints the reviewer's tokens for each run. The ceilings: 80,000 tokens for each run of the scope, threat model and tests (`REVIEW_MAX_TOKENS`), and each agent card's step and output limits (`packages/review/src/method`). Retest runs no model on this side. Price the tokens at [Anthropic's pricing](https://platform.claude.com/docs/en/about-claude/pricing) for `REVIEW_MODEL`.

Measured cost of one run: not measured yet. It goes here after the first `e2e:docker` run with the key.

</details>

## Status and evidence

The desk runs locally with Docker: the customer console, the architect desk with module switches, and the first module, the AI security review, through every step from scope to sign-off. Nothing is deployed yet.

| Kind | What it proves | Status |
| --- | --- | --- |
| Unit and API tests | The engine, judges, trace, controls mapping, fixes, retest, sign-in and routes behave as designed, with a scripted model | <!-- count:total -->254<!-- /count --> tests pass on every change: <!-- count:review -->104<!-- /count --> in the review engine, <!-- count:api -->82<!-- /count --> in the API, <!-- count:web -->68<!-- /count --> in the web app |
| End to end, scripted | The whole review from nothing to a signed decision and a matching evidence pack, through the API and in the browser | Twice each, on every pull request |
| End to end, real model | The reviewer finds health-assist's deliberate gap with Claude, against health-assist in Docker | Built, run by hand. Not yet recorded |

| State | What |
| --- | --- |
| Built and tested | Scope, threat model, tests, fix, guardrail, retest, control mapping, sign-off, the evidence pack, passkey sign-in, the audit log (milestones M1 to M7) |
| Switched on | Type check, lint, tests and both scripted end-to-end runs, on every pull request and push to `main` |
| Not yet measured | The cost of a real run, and a recorded real-model review of health-assist |
| Not deployed | It runs locally only. A push doesn't deploy |
| Next | M8 Launch: record the final run for the site's replay, then live runs behind a flag ([issues](https://github.com/euginevd/arch-desk/milestones)) |

| Ground rule | Position |
| --- | --- |
| Demo data | Every target, member and claim is synthetic. No real customers or real people's data |
| Framework references | Every ASI number, ETSI clause, ISO control and ISM reference is checked against its primary source before it goes into code, a trace or the evidence pack |
| Visibility | Private until launch (M8) |

## Companion projects

| Project | Role |
| --- | --- |
| [health-assist](https://github.com/euginevd/health-assist) | The first target: Ivy, the AI agent at a fictional health insurer, with deliberate gaps behind switches so the review has something to find. arch-desk calls its stable review endpoint |
| [arcvault-site](https://github.com/euginevd/arcvault-site) | The website. Its Home hero replays a recorded arch-desk run, step by step, from the trace this repo writes |

bank-assist (card disputes) is planned as the second target.

## Repository map

<details>
<summary><b>What each folder holds</b></summary>

```
apps/
  api/        Sign-in, sessions, the desk and console routes, reviews and the job runner
  web/        The customer console (/app) and the architect desk (/desk)
  home/       The project page
packages/
  review/     The review engine: fixed tests and their judges, test profiles, the trace, the reviewers
  web-core/   Code the web shells share
scripts/      Start a review from the command line, the end-to-end checks and the README counts
docs/         The reviewer's threat model and screenshots of each step
```

The stack: TypeScript on Node in Docker; Postgres with numbered SQL migrations applied when the API starts; the API on Hono; the web app on React and Vite; Claude through the Anthropic API and the AI SDK, for the reviewer.

</details>
