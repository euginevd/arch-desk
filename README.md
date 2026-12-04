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

For health-assist from its own repo in Docker too, add `-f docker-compose.yml -f docker-compose.review.yml` to the command and add its endpoint as `http://health-assist-api-1:8000` (token: its test member, `M-1001`). Without health-assist, `npm run stub` stands in at the same endpoint on 127.0.0.1:8790; run the API outside Docker (`npm run dev` in `apps/api`). The scripts can set and approve the endpoint for you:

```sh
npm run review -- --endpoint http://127.0.0.1:8790   # set and approve the endpoint, then one review
npm run review                    # one review, printed step by step as it is saved
npm run test:review -- --endpoint http://127.0.0.1:8790   # two reviews, checking the gap is found
```

## Checks

`npm run install:all`, then `npm run typecheck`, `npm run lint` and `npm test`. The engine's tests use a scripted model and the stub, so they need no key.

## Guardrails

Demo data only. The reviewer calls only the review routes of an endpoint the architect approved, never a URL the model picks, and treats everything the target returns as data. Each review has a step cap, a token budget, a time limit and a stop button.
