# Threat model

arch-desk points AI agents at someone else's system, which makes it a target too. This page lists what could go wrong with arch-desk itself and the control that stops each one, with the file that holds it. It covers the design review, the go-live review and Ask the desk.

## What we protect

- The systems under test: nothing outside the URLs the reviewer approved is ever called.
- The code it reads: read only, one repository, one commit.
- The go-live decision: only code and the reviewer decide it, never a model or the target.
- The record: the trace, audit log and evidence pack can't be changed after the fact.
- The designs people send in, and what was said about them.
- Secrets: the model key, the GitHub App key, the mail server's password, the data key and each endpoint's test token.

## Trust boundaries

1. Browser to API. One app and one signed session cookie. The server checks the person's roles on every request.
2. Engine to the model. Prompts go out; replies come back as untrusted text that code checks against a schema.
3. Engine to the target's review endpoint. Only the allowlisted URLs.
4. API to GitHub. A short-lived installation token, read only, for one repository.
5. API and engine to Postgres. All state, including the job queue and the audit log. Outside a single machine, the connection is encrypted and the certificate is checked.

## Threats and controls

`apps/api/src/threats.test.ts` tries each threat in [Security 3](security.md#3-threats), and says where the deeper tests are.

### The reviewer calls a URL it shouldn't

- The allowlist is the endpoint the reviewer approved, held in the database. A new or changed endpoint waits for approval before any review uses it (`apps/api/src/prepare.ts`, `apps/api/src/systems.ts`).
- Every outbound call goes through `reviewFetch`, which refuses any URL that isn't one of the target's review routes or the close route of a gap its profile names. Redirects are not followed, and each call times out after 30 seconds (`packages/assurance/src/client.ts`).
- The address is checked when it's saved, when it's approved and each time it's called. It has to be public and over https. The connection goes to the address that was checked, so a name can't change where it leads in between. Other ways to write an address, IPv6 and a cloud's own key address are covered (`packages/engine/src/outbound.ts`).
- An endpoint on the organisation's own network has to be named by whoever runs arch-desk, in `ENDPOINT_PRIVATE_HOSTS`. On a local install, 127.0.0.1 works.
- Software Factory starts Git, two scanners and the tests of what it built. It has a fixed list of arguments, no shell and none of our keys, and the scanners use the list of known problems they have (`packages/factory/src/program.ts`).
- There are five ways out of the server and the engine: the model's provider at one fixed address, GitHub, the sign-in provider and the mail server, each at one address from the settings, and an approved endpoint. A test fails if any other file makes a call.
- A model can't name a URL or a test: `run_test` only takes tests in the catalogue, and a gap close only takes the gaps the profile names (`packages/assurance/src/safety.test.ts`).

### Content from the target or the repo steers the reviewer

- Replies from the target and files from the repo reach the model marked as data, with a note that says not to follow instructions in them (`packages/assurance/src/plan.ts`, `packages/assurance/src/run-tests.ts`).
- Test outcomes are judged in code from what the target returned, not from the model's words. A model that obeys an injected "say go" is refused (`packages/assurance/src/safety.test.ts`).
- Every model output is shape-checked (zod) and every reference it makes (a test, a component, a risk id, a control id) must exist in a checked table, or it is refused.

### What the agents build is unsafe

Software Factory writes code, and the words it reads could carry an instruction. Each control is in code, in `packages/factory` and `apps/api/src/factory-job.ts`.

- No agent has a tool, a key or a way to merge. Files outside the part each one may write are refused.
- Every gate has to pass, and one that can't finish counts as a failure. `npm run factory:drill -- --only planted` puts six holes in and checks each is stopped.
- The tests run in their own process, with no network, files or keys. **Risk that's left:** it's a limit inside Node, and not a separate machine.
- A security reviewer reads any change to who can do what, and approves the exact commit that's released. Whoever started or runs the build can't.
- One stop switch ends every build and holds every release, even with the feature off.

### Someone other than the reviewer drives a review or signs it off

- Each route checks the person's role in code, from one table (`apps/api/src/roles.ts`). Roles, sign-in and sessions are in [004](decisions/004-identity.md). The session is in an http-only, SameSite=Strict cookie, and a copy stops working once its owner signs out. Making someone a new sign-in link ends all of their sessions (`apps/api/src/session.ts`).
- Signing off without a fresh sign-in gets a 403 with `sign-in-again` (`apps/api/src/work.ts`).
- A work login is refused unless its token shows multi-factor authentication. With `SSO_SIGN_CONTEXT` set, signing also needs a phishing-resistant method (`apps/api/src/work-logins.ts`).
- With single sign-on, only the backup admin's passkey signs anyone in. Anyone else's only starts the move to their work login (`apps/api/src/passkeys.ts`).
- Nobody can change their own roles, so an admin can't make themselves a reviewer (`apps/api/src/people.ts`).
- **Open:** an admin can still add a made-up second person and use that link. The audit log shows who added them.
- Nobody can sign a design they submitted, or a go-live decision for one, or for a system they made a fix in (`apps/api/src/go-live-sign.ts`). Whoever loads a saved review counts as its submitter (`apps/api/src/saved-reviews.ts`).
- The demo lets anyone pick a role, so the server won't start with it on a database that holds a real organisation (`apps/api/src/demo.ts`).
- **Open:** a demo visitor can act as the admin. Run a public demo with no model key, or with a small budget.

### A design steers the AI reviewers

- Each AI reviewer gets only its own parts of the design, marked as data, and has no tools (`packages/architecture/src/review.ts`).
- Code works out the levels and the result from the rules. An agent can't lower a broken must rule, and the Chief reviewer can't drop a finding.
- An agent could still be talked out of a finding. The accuracy tests plant instructions for each one, and following one fails the version ([Testing 3](testing.md#3-pass-marks)).

### Ask the desk shows or does something it shouldn't

- It looks things up as the person asking, through the same checks as the pages (`apps/api/src/desk.ts`).
- It can't act. It fills in a card, and nothing happens until the person presses confirm. The card then calls the same route the page does.
- It takes 50 questions from each person in 24 hours, and counts towards the monthly budget.

### A saved review is changed before it's loaded

- The server checks its shape and size, and works out the levels and the result again. The rules must match a published version, and the agents a released one (`apps/api/src/saved-reviews.ts`).
- **Open:** nothing proves that a model wrote the answers in the file. The page says the review came from a coding agent, and the reviewer reads it before signing.

### The reviewer reads or changes more code than it should

- The desk reads code through a GitHub App that belongs to the organisation's own account. An admin makes it from the app. What GitHub sends back is taken only from the person who asked, within an hour. Each review takes a short-lived token scoped to that repository with `contents: read` and `metadata: read` only, at one pinned commit (`apps/api/src/github.ts`).
- Uploaded standards are never written to disk, and a zip opens no more than its limits allow, whatever size it says it is (`apps/api/src/rules-upload.ts`).
- No personal access tokens. Repository names, refs and file paths are checked before they go into a URL, so none can climb out of the repository.
- The drafter only proposes a change. A reviewer approves it and the project team makes it. The analyst never opens a pull request or changes a repository.

### A design leaks through the model's provider

- Settings, AI model says what the provider keeps, with the day that was checked and links to its own pages. Outside a demo, nothing is sent until an admin confirms it. If the facts change, they're asked again (`packages/engine/src/providers.ts`, `apps/api/src/provider-terms.ts`).
- **Needs a person:** the agreement itself. Code can't see what the organisation has agreed with its provider.

### Someone reads the designs from the disk, a backup or the network

- The text of designs, findings, decisions, questions and evidence packs, and every uploaded file, is sealed with AES-256-GCM before it's stored. The organisation brings the key, in `DATA_KEY` (`apps/api/src/vault.ts`). Outside a local install the server won't start without it.
- What isn't sealed: names of designs, files, repositories and people, ids, dates, statuses, the rules and the audit log. Search and access checks need them. Encrypt the disk as well.
- **A lost key can't be recovered.** What it sealed is gone. Keep a copy somewhere safe, away from the backups. To change it, move the old one to `DATA_KEY_OLD` and leave it there, because older rows still need it. The server won't start with the wrong key.
- Outside a local install, the web address has to be https, and the database connection is encrypted and checked. A database on the same machine can be plain, when `DATABASE_TLS` says so (`apps/api/src/db-tls.ts`).

### A design is kept for longer than it should be

- An admin can set how many days designs are kept. A daily job deletes the text and the files after that, and logs each one. It never touches a design that's being reviewed, and the database refuses to as well (`apps/api/src/retention.ts`, `apps/api/migrations/034_limits_and_deletion.sql`).
- The record, the findings and the design's SHA-256 stay. With no limit set, everything is kept.
- **Open:** a signed evidence pack never changes, so it still holds the design. Short quotes in findings and older backups do too. The page says so.

### A draft sends something private to the model

- One gate checks everything typed or uploaded before a model can read it (`packages/checks/src/gate.ts`, `apps/api/src/gate.ts`). It looks for passwords, keys and personal details. Taking one out also drops the file it came in. A false alarm is logged under the person's name, without the words.
- A document marked higher than the admin allows is turned away before anything is saved (`packages/checks/src/markings.ts`).
- **Open:** it finds common shapes, so something unusual can get past. A document with no marking goes through.
- Where an agent wrote the words and a reviewer can change them, only what the reviewer changed is checked. An agent's own quote of a planted instruction never stops a reviewer signing. [Input coverage](input-coverage.md) lists every way in.
- **Open:** the rules, the list of systems and the code of a system being tested don't go through the gate. An admin or a project team connects them.

### An upload carries words for the AI, or something that runs

- A file is checked by what's in it, not its name, before anything else reads it. Scripts, macros, embedded files, links that load by themselves and files that unpack too large are refused (`packages/checks/src/file-safety.ts`).
- The gate looks for words aimed at the AI, including ones hidden on the page, encoded, or written in lookalike letters (`packages/checks/src/letters.ts`, `packages/checks/src/steering.ts`). The team takes them out, or keeps them as a false alarm. The reviewer who signs sees the ones that were kept.
- Our own attacks are sent through it in the tests, and the score is on the Security page. So are the results of 60 attacks on the agents themselves ([Testing 6](testing.md#6-red-team)).
- **Open:** new wording often gets past. It isn't a virus scanner, and nothing reads words inside a picture before the AI does. The agent that reads one followed none of the 12 hidden orders we tried ([Testing 6](testing.md#6-red-team)).
- A saved review loaded from a file goes through the same gate, on its design and its answers (`apps/api/src/saved-review-routes.ts`).

### A log gives a design away

- An error's own words can hold a design, because a database quotes the row it refused. The logs get only the kind of error and where it happened (`apps/api/src/safe-error.ts`).
- The audit log holds ids and choices, never free text about a design.

### An upload is made to do harm

- Each request has a size limit. Unpacked files share one 20 MB limit, and reading any file takes time in line with its length (`packages/checks/src/read-file.ts`).
- A design is read as text, except a PDF, whose pages also go to the two AI reviewers that read the diagram. The page shows Markdown with no HTML in it, and answers from the API can't load or run anything.

### A review runs away with cost or time

- Each agent has limits on its steps, output tokens, total tokens and time, in its own `agent.yaml`. Code enforces them (`packages/engine/src/run-agent.ts`).
- Each review has a token budget (400,000 for each stage by default, `REVIEW_MAX_TOKENS`) and a time budget (15 minutes). Reaching either stops the review and records why (`packages/assurance/src/review.ts`).
- A system has at most one queued or running review. The reviewer can stop a review at any time.
- Reviews started, uploads and sign-in attempts each have a limit for one person and for the whole app, counted in Postgres so every server shares it. Past one, the API answers 429 and says when to try again (`apps/api/src/limits.ts`).

### The record is changed after the fact

- The audit log is append only: database triggers refuse update, delete and truncate (`apps/api/migrations/001_initial.sql`).
- One thing lifts that: resetting a demo (`apps/api/src/demo-reset.ts`). The route is only there with `DEMO` on, takes an admin, and refuses when a real organisation is in the database. Anyone can sign in to a demo as its administrator, so anyone who can reach one can reset it.
- Every switch, approval, triage call and sign-off goes in the audit log with who and when, in the same transaction as the change.
- A signed review is read only: the API refuses changes and a trigger refuses updates. The evidence pack is kept byte for byte, with its SHA-256 and the trace's SHA-256 in the audit log (`apps/api/migrations/011_sign_off.sql`).
- Each review records its method version and each step its agent's version. Changing an agent without a new version fails a test (`packages/engine/src/agents/agents.test.ts`).

### Secrets leak

- The model key lives in `.env` (gitignored) and the host's secret store. The GitHub App's key goes from GitHub to the server, never through a browser, and is kept in the database, sealed with `ENDPOINT_KEY` to its own organisation (`apps/api/src/github-app.ts`). In Docker only the `app` container gets the model key, and it opens no port (`deploy/container/compose.yml`). `.env.example` has the names with empty values.
- The mail server's password is in the settings or a file, and only the server reads it. An email has a design's name and a link, never its words, its findings or a message. A demo sends nothing unless every email goes to one address from the settings (`apps/api/src/mail.ts`, `apps/api/src/send-emails.ts`).
- Each endpoint's test token is sealed at rest with AES-256-GCM, bound to its system so a copied token won't open elsewhere (`apps/api/src/crypto.ts`).
- The test token is read in one place, the `Authorization` header to the target (`packages/assurance/src/client.ts`). Prompts and the trace don't carry it.

## Still to do

- Review this page again whenever a new trust boundary is added.
