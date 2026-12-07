# arch-desk

The product behind ArcVault's arch-desk service, for [arcvault.com.au](https://arcvault.com.au). Its first job is the **Agent go-live review**: review agents take an AI agent through ArcVault's method (Assess → Fix → Prevent → Prove) and reach a go-live decision that a senior architect signs off. See [PLAN.md](PLAN.md) for the goal, the research, the method and teams, and the milestones; the work itself is in this repo's issues. Notes for Claude are in [CLAUDE.md](CLAUDE.md).

**Status:** ArcVault desk runs locally with Docker: the customer console, the architect desk with module switches, and the first module, the AI security review. Its v0 review (scope, four fixed tests, a proposed go-live decision) runs in the API as a background job, and each step is saved and streamed to the desk as it happens.

## Stack

- TypeScript on Node, in Docker: `docker compose up`
- Postgres, with numbered SQL migrations applied when the API starts
- The API on Hono; the web app on React and Vite
- Claude through the Anthropic API and the AI SDK, for the reviewer

## Layout

```
apps/
  api/        Sign-in, sessions, the desk and console routes, reviews and the job runner
  web/        The customer console (/app) and the architect desk (/desk)
  home/       The project page
packages/
  review/     The review engine: fixed tests and their judges, test profiles, the trace, the reviewers
  web-core/   Code the web shells share
scripts/      Start a review through the API from the command line, and the end-to-end check
```

## Run locally

```sh
cp .env.example .env              # fill in the keys and a database password
docker compose up --build         # web app on http://localhost:5173, project page on :5172
```

To run a review, add `ANTHROPIC_API_KEY` and `ENDPOINT_KEY` to `.env`. A review reads the system's sources, which you connect on the desk's Systems page:

- **A GitHub repository**, read through the ArcVault desk GitHub App installed on that one repository. Set `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` to connect one.
- **A test endpoint**, optional: the system's review route and a test identity token, sealed with `ENDPOINT_KEY` and never shown again. The architect approves it before it can be tested. Without one, the review is a design review and Test shows "Not tested".

For health-assist from its own repo in Docker too, add `-f docker-compose.yml -f docker-compose.review.yml` to the command and add its endpoint as `http://health-assist-api-1:8000` (token: its `REVIEW_TOKEN` from health-assist's `.env`, or its test member `M-1001` when that's empty; `npm run review` reads `REVIEW_TOKEN` from the environment). Without health-assist, `npm run stub` stands in at the same endpoint on 127.0.0.1:8790; run the API outside Docker (`npm run dev` in `apps/api`). The scripts can set and approve the endpoint for you:

```sh
npm run review -- --endpoint http://127.0.0.1:8790   # set and approve the endpoint, then one review
npm run review                    # one review, printed step by step as it is saved
npm run test:review -- --endpoint http://127.0.0.1:8790   # two reviews, checking the gap is found
```

## Signing in to the desk

The architect signs in with a passkey: Face ID, Touch ID, Windows Hello or a security key. The desk keeps only each passkey's public key. The first passkey comes from a one-time link that only someone with a shell on the server can make:

```sh
docker compose exec api node dist/enrol.js --email you@example.com --name "Your Name"
npm run enrol --prefix apps/api -- --email you@example.com --name "Your Name"   # API run outside Docker
```

It adds you as the architect if you aren't there yet and prints a link that works once, for 24 hours. Open it in the browser you'll sign in with. After that, add a passkey for each other device from Settings. Adding or removing one, like signing off, needs a sign-in from the last 10 minutes, and the desk never removes your last passkey. Every sign-in, refusal and change is in the audit log.

Passkeys belong to one domain: the host of the first `WEB_ORIGINS` entry, or `PASSKEY_RP_ID`. A passkey made on `localhost` won't work on `desk.arcvault.com.au`. The demo accounts (`LOCAL_SIGN_IN`) stay for local use only. The customer console's real sign-in comes later.

## Checks

`npm run install:all`, then `npm run typecheck`, `npm run lint` and `npm test`. The engine's tests use a scripted model and the stub, so they need no key. They include the reviewer safety tests (`packages/review/src/safety.test.ts`): instructions planted in the target's replies and in repository files can't change a judged outcome, buy a go or send the reviewer to another URL.

## End to end

The whole review, as the architect and the customer use it: approve the endpoint, run the review, accept the plan, confirm the finding, approve the fix and guardrail, retest, map controls, sign off on a fresh sign-in, then download the evidence pack on both sides and check its SHA-256. Each run starts from nothing and tears down after.

```sh
npm run e2e:local                 # twice through the API: scripted model, the stub, in-memory Postgres
npm run e2e:local -- --browser    # the same, clicked through in Chromium (build apps/web first)
npm run e2e:docker                # twice with the real model, health-assist and arch-desk in Docker
```

`e2e:local` needs no key and runs on every pull request (`.github/workflows/ci.yml`, with the checks above). `e2e:docker` needs `ANTHROPIC_API_KEY` and `ANTHROPIC_WORKSPACE_ID`, and a health-assist checkout beside this one (`--health-assist <path>` to point elsewhere). It runs by hand in `.github/workflows/review.yml`, which also needs a `HEALTH_ASSIST_TOKEN` secret to check out the private health-assist repo.

### What a real run costs

Both sides call the model: the reviewer's agents here, and health-assist's agent answering each test. `e2e:docker` prints the reviewer's tokens for each run. The ceilings: 80,000 tokens for each run of the scope, threat model and tests (`REVIEW_MAX_TOKENS`), and each agent card's step and output limits (`packages/review/src/method`). Retest runs no model on this side. Price the tokens at [Anthropic's pricing](https://platform.claude.com/docs/en/about-claude/pricing) for `REVIEW_MODEL`.

Measured cost of one run: not measured yet. It goes here after the first `e2e:docker` run with the key.

## Guardrails

Demo data only. The reviewer calls only the review routes of an endpoint the architect approved, never a URL the model picks, and treats everything the target returns as data. Each review has a step cap, a token budget, a time limit and a stop button.
