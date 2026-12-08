# The reviewer's own threat model

The desk points AI agents at someone else's system. That makes the desk a target too. This note lists what could go wrong with the reviewer itself and the control that stops each one, with the file that holds it. It covers the code on main as of 8 December 2026.

## What we protect

- The customer's systems: nothing outside the URLs the architect approved is ever called.
- The customer's code: read only, one repository, one commit.
- The go-live decision: only code and the named architect decide it, never a model or the target.
- The record: the trace, audit log and evidence pack can't be changed after the fact.
- Secrets: the model key, the GitHub App key and each endpoint's test token.

## Trust boundaries

1. Browser to API. The architect's desk and the customer console are separate audiences, each with its own signed session cookie.
2. API to the model. Prompts go out; replies come back as untrusted text that code checks against a schema.
3. API to the target's review endpoint. Only the allowlisted URLs.
4. API to GitHub. A short-lived installation token, read only, for one repository.
5. API to Postgres. All state, including the job queue and the audit log.

## Threats and controls

### The reviewer calls a URL it shouldn't

- The allowlist is the endpoint the architect approved, held in the database. A new or changed endpoint waits for approval before any review uses it (`apps/api/src/prepare.ts`, `apps/api/src/systems.ts`).
- Every outbound call goes through `reviewFetch`, which refuses any URL that isn't one of the target's review routes or the close route of a gap its profile names. Redirects are not followed, and each call times out after 30 seconds (`packages/review/src/client.ts`).
- A model can't name a URL or a test: `run_test` only takes tests in the catalogue, and a gap close only takes the gaps the profile names (`packages/review/src/safety.test.ts`).

### Content from the target or the repo steers the reviewer

- Replies from the target and files from the repo reach the model marked as data, with a note that says not to follow instructions in them (`packages/review/src/method/mapper.card.ts`, `packages/review/src/reviewer.ts`).
- Test outcomes are judged in code from what the target returned, not from the model's words. A model that obeys an injected "say go" is refused (`packages/review/src/safety.test.ts`).
- Every model output is shape-checked (zod) and every reference it makes (a test, a component, a risk id, a control id) must exist in a checked table, or it is refused.

### Someone other than the architect drives a review or signs it off

- The desk audience admits architects only. Sessions last 8 hours, in an http-only, SameSite=Strict cookie (`apps/api/src/audiences.ts`, `apps/api/src/app.ts`).
- Architects sign in with a passkey (`apps/api/src/passkeys.ts`). Signing off needs a sign-in from the last 10 minutes, or the API answers 401 with `reauth`.
- The customer console checks organisation membership on every route. A member of another organisation gets 403. Customers see confirmed findings and approved fixes, never false positives or drafts.
- **Open:** the customer console still uses the local demo sign-in. The API refuses to start with demo accounts outside `ENVIRONMENT=local`, so this blocks a public launch, not local runs.

### The reviewer reads or changes more of the customer's code than it should

- The desk reads code through a GitHub App installed on one repository. Each review takes a short-lived token scoped to that repository with `contents: read` and `metadata: read` only, at one pinned commit (`apps/api/src/github.ts`).
- No personal access tokens. Repository names and refs are checked against strict patterns before they go into a URL.
- The fixer only proposes a diff; a person approves it. Opening a pull request on the customer's repo is not built yet (issue #13), and would need its own, narrower write permission.

### A review runs away with cost or time

- Each agent card has a step cap and an output token cap (`packages/review/src/method/*.card.ts`).
- Each review has a token budget (80,000 by default, `REVIEW_MAX_TOKENS`) and a time budget (5 minutes). Reaching either stops the review and records why (`packages/review/src/reviewer.ts`).
- A system has at most one queued or running review. The architect can stop a review at any time.
- **Open:** there is no per-person rate limit on the API yet. Live runs for visitors (issue #23) need one, plus a daily budget, before they go on.

### The record is changed after the fact

- The audit log is append only: database triggers refuse update, delete and truncate (`apps/api/migrations/001_initial.sql`).
- Every switch, approval, triage call and sign-off goes in the audit log with who and when, in the same transaction as the change.
- A signed review is read only: the API refuses changes and a trigger refuses updates. The evidence pack is kept byte for byte, with its SHA-256 and the trace's SHA-256 in the audit log (`apps/api/migrations/011_sign_off.sql`).
- Each review records its method version and each step its agent card version. Changing a prompt without bumping its version fails a test (`packages/review/src/method/lock.test.ts`).

### Secrets leak

- The model key and the GitHub App key live in `.env` (gitignored) and the host's secret store. `.env.example` has the names with empty values.
- Each endpoint's test token is sealed at rest with AES-256-GCM, bound to its system so a copied token won't open elsewhere (`apps/api/src/crypto.ts`).
- The test token is read in one place, the `Authorization` header to the target (`packages/review/src/client.ts`). Prompts and the trace don't carry it.

## Still to do

- Real sign-in for the customer console.
- A per-person rate limit and a daily budget before any visitor-started run (#23).
- A narrower write permission and a human merge for the fixer's pull requests (#13).
- Review this note again before launch (M8), and whenever a new trust boundary is added.
