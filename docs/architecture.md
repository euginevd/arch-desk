# Architecture

*This page describes the finished app. The [README](../README.md#status-and-limitations) says what's built today.*

arch-desk is one app, with agents that each do one job.

## 1. Agents

Each agent does one job and is reused wherever that job comes up. Code calls the ones a step needs, and a person decides at the end of it ([007](decisions/007-agents.md)).

| Phase | Agents |
| --- | --- |
| Initiate | Request helper, request adviser |
| Business case | Case writer |
| Design, writing one | Design writer, document sorter, section rewriter, diagram redrawer, finding answerer, design checker |
| Design, reviewing one | Enterprise, domain, solution, security and chief reviewers, threat analyst |
| Build and test, with Software Factory on | Planner, builder, verifier, gatekeeper |
| Transition, with AI testing on | Tester, drafter |
| Operate | Portfolio planner, lead planner |
| Every phase | Desk assistant |

[AI reviewers](ai-reviewers.md), [Analysts](analysts.md), [Planners](planners.md), [Requests](requests.md) and [Software Factory](software-factory.md) have the details. [From approved money to a system switched off](lifecycle.md) says what people do in each phase.

## 2. Flow

![Nothing gets built or goes live without a signature. How a design passes from one team to the other](images/flow.svg)

If testing shows the design was wrong, the system doesn't go live and the design goes back to review. The new decision record replaces the old one, which stays on file, marked superseded and linked to the new one.

The portfolio plan sits beside this flow, not in it. Every signed design joins its list of systems ([Planners 2](planners.md#2-workflow)).

## 3. Agent files

Every agent is set up the same way. It has its own folder in `agents/`, which holds:

- **Persona and rules:** a markdown file that says who the agent is, what it does and what it must never do. This is its prompt.
- **Skills:** what it knows how to do, each in its own markdown file.
- **Settings:** its version, its AI model, the tools it can use and its limits. The engine enforces the tools and limits in code, so an agent can't get past them by ignoring its persona.
- **Change history:** what changed in each version, and why.

The files are:

```
agents/security-architect/
  PERSONA.md      persona and rules
  skills/         one folder per skill, each with a SKILL.md
  agent.yaml      version, model, tools, what it reads and its limits
  CHANGELOG.md    what changed in each version, and why
  versions/       a copy of each released version, to go back to
```

An agent.yaml looks like this:

```yaml
name: security-architect
version: 1.2.0
model: claude-sonnet-5-6
thinking: high # low, medium or high. Left out, it's the model's own default
tools: # an agent with none has []
  - find_past_decisions
reads: # the parts of the work it's handed
  - diagram
  - data
  - security-rules
limits:
  steps: 12 # calls to the model
  outputTokens: 6000 # written in one step
  totalTokens: 200000 # in and out, across the run
  minutes: 10
```

### 3.1 Versions

| What changed | Version | What it needs first |
| --- | --- | --- |
| A new tool, wider access or a new model | Major | A new go-live review: accuracy scores and a human check ([Testing 1](testing.md#1-layers)) |
| How the prompt behaves, or its limits | Minor | A retest: new accuracy scores |
| Wording only | Patch | Nothing |

Every review records each agent with its version, such as `security-architect@1.2.0`.

To release a change, edit the agent's files, then run `npm run agent:release` with the agent, the level and why. It sets the version, adds the line to the change history and keeps a copy. A test fails if an agent's files changed without a new version.

An agent can be upgraded without changing the app. *Proposed:* each organisation chooses when to take a new version, and can go back to the one before.

## 4. Parts

The rest of this page is *proposed*, apart from what's in [Decisions 1](decisions/README.md) and what's called today's. That's already in the repo and gets reused.

| Part | What it does | Today |
| --- | --- | --- |
| Web app | Everything people see in a browser | Built for go-live reviews |
| Server | Handles sign-in, roles and records | Built, with passkeys. Single sign-on is built as code, and not tried on a real tenant yet |
| Review engine | Runs each review step by step, and saves as it goes | Built, in its own container, but it expects an AI system |
| Checks | The plain code checks, starting at intake | Built for go-live reviews |
| Agents | One job each, in `agents/`. The code that runs a review, a go-live check or a plan is in `packages/` | All of them |
| Skills | Package the agents and checks for a coding agent | New |
| Assistant | Answers questions, and gets an action ready for the person to confirm | New here. Its screen is built in travel-claims |

How they connect:

- The web app talks only to the server.
- The server puts a review in a queue, and the engine picks it up. It runs in the background, so people can close the browser and come back. That's today's.
- The engine gives each agent only the tools named in its own file.
- Skills use the agents and checks directly, with no server.

### 4.1 Coding agents

A coding agent gets arch-desk in two layers:

- **AGENTS.md:** a short file of instructions at the top of a folder. The arch-desk repo has one for agents that build arch-desk. A project under review doesn't need one. Its first step is to connect its rules ([5.2](#52-rules-connection)).
- **Skills:** one folder each, with a SKILL.md. The agent sees a short description of each skill, and opens the whole file only when the job needs it.

People work in their own project, with arch-desk installed as a plugin. They don't clone arch-desk or the rules repo. Only people who change the tool or the rules do that. One plugin holds all the skills, which keeps their updates together. Two matter most: `connect` says where the rules are ([5.2](#52-rules-connection)), and `review-design` holds everything a review needs. Both work even when the project has no AGENTS.md.

What each tool reads by itself, from its own docs on 23 December 2026:

| Tool | AGENTS.md | Skills in the project |
| --- | --- | --- |
| Claude Code | Yes, if there's no CLAUDE.md | .claude/skills/ |
| Codex | Yes | .agents/skills/ |
| Grok Build, called Cursor until November 2026 | Yes | .agents/skills/, .cursor/skills/ or .claude/skills/ |

All three can also install skills from a plugin. One skills folder in the repo feeds a plugin for each.

## 5. Records

| What | Where it's kept | The rule |
| --- | --- | --- |
| Designs | The text in the database, and uploaded files in file storage, which the engine can only read. A repo stays where it is | Each review names the exact version it read |
| Rules | Files in Git, in the organisation's own repo. Reef's will be in the reef-architecture repo | A change to a rule goes through a pull request. arch-desk only reads the repo, which can be private. The skills can read a folder instead ([5.2](#52-rules-connection)) |
| List of systems | Files in the rules repo's systems/ folder, except its README, plus every signed design | Each portfolio plan names the version it used |
| The review record, with its findings and draft | Database | Can change until the record is signed |
| Signed decisions and plans | Database, with an evidence pack to download | Locked once signed. Only its status, and a link to the record that replaces it, can be added. The pack's fingerprint shows if a copy was changed. A plan has no pack yet |
| Exceptions | Database | Each has the reviewer who approved it, someone else who owns the risk, and an end date. Renewing one makes a new record |
| Audit log | Database | Entries can be added, never changed or deleted. Only resetting a demo clears it |

A design's Markdown is its only source. Its key facts, drawings and downloads are made from it ([005](decisions/005-solution-designs.md)). Its words are sealed, so the server searches them in memory and keeps no index ([012](decisions/012-stored-designs.md)).

The database is PostgreSQL. It, the evidence pack, the lock and the audit log are today's.

Skills have no database. Their drafts are files ([Experience 6](experience.md#6-coding-agent)).

### 5.1 Rule files

Each rule is one short markdown file in Git. The top part is for code, and the rest is in plain words. This one is Reef's:

```
---
id: STD-001
name: Customer data stays in Australia
owner: Chief information security officer
type: standard      # principle, standard or pattern
strength: must      # must or should
---

Confidential and Restricted data, with its backups, logs and traces, is stored
and processed in Sydney and Melbourne only.

Why: Australian law and regulators keep their hold on it.
Passes: the database, its backups and the AI model all run in Sydney.
Fails: customer notes go to an AI model in another country.
```

- **Must or should:** this decides how serious it is to break the rule ([AI reviewers 4.1](ai-reviewers.md#41-levels)).
- **Why:** one short line on what the rule is for, so a reviewer can judge an exception.
- **ID:** it never changes, and is never used twice.
- **Folders:** principles/, standards/ and patterns/, at the top of the rules repo. Those three are all it needs to start.
- **To read, not to check against:** Markdown files in blueprints/, and docs/roadmap.md, load with the same version and show in the Architecture library. No AI reviewer is given them. One that can't be read is left out, and never holds up the rules. A version loaded before arch-desk read them has none until the next sync or upload.
- **Check:** code reads every file when a new version loads. If a part is missing, that version can't be published.

### 5.2 Rules connection

Connecting the rules is the first thing anyone does, before any review. arch-desk only reads the rules, and ships with none of its own. Connect your own organisation's rules, or use reef-architecture to try it. The steps are *proposed*.

**In a coding agent,** once for each project:

1. Install the plugin ([4.1](#41-coding-agents)).
2. Run the `connect` command, with a GitHub repo or a folder on the computer. It checks that the rules load, then saves where they are in a small file in the project, `arch-desk.yaml`. Nobody edits that file by hand.
3. Ask for a review. The skill gets the rules first, then the review starts.

How that works:

- **The command:** it's a skill called `connect`. In Claude Code, that's `/arch-desk:connect` and then the repo or the folder. In Codex, type `$` and pick it. In Grok Build, it's in the `/` menu. Asking in plain words works too.
- **One file for all three tools:** they don't all read AGENTS.md the same way, and everyone on the project shares this file.
- **No GitHub account:** use a folder. Its path only works on that computer, so a team shares the repo's address instead.
- **Version:** with a repo, it uses the newest rules on the main branch, and the draft names them. A folder may have no version, so the draft says that and gives the date. The web app shows it if they aren't the published version.
- **Private repo:** it uses the person's own Git access, so it works if they can already open the repo. arch-desk keeps no key.
- **Read only:** the skill never changes the rules. The person's own access may allow more, so the repo's owner still controls who can change a rule.
- **Agents stay offline:** plain code gets the rules before any agent starts. Codex asks before it goes online, and a folder avoids that.

**In the web app,** once for the whole organisation, from a GitHub repo or from uploaded files. It's built:

1. An admin presses Connect GitHub, on Overview the first time and under Connections after that.
2. On GitHub, they give arch-desk read-only access to the one repo with the standards. Nobody types its name: arch-desk asks GitHub which one it was. On GitHub that's an app that can only read files, and a private repo works the same way. A public repo needs it too. The app's key is a secret ([Security 1](security.md#1-assets)).
3. arch-desk reads the repo and checks every rule file. After that, Sync now reads it again.
   Or they upload files, folders or zips, which load the same way. There's nothing to sync, so a change is another upload.
4. A lead reviewer looks at the version and publishes it. Reviews use it from then on.

**With no rules connected:**

- **In a coding agent:** the review doesn't start. The skill says so and offers `connect`, with reef-architecture as the sample. Other people can use that sample once its repo is public.
- **In the web app:** no review starts until a version is published. Until then the server takes no new designs, and only the Admin portal opens. Publishing also starts any complete design that was already waiting. A new install has none, so its administrator connects a repo first, such as reef-architecture.

### 5.3 Search at a large bank

This isn't built. It's the design to use once there are a few thousand designs, or many people searching at once ([012](decisions/012-stored-designs.md)).

1. **Encrypt the whole database** with a key in the bank's own key store. The database can then read the words, and the disks and backups stay unreadable.
2. **Keep a search copy of the words** in the same PostgreSQL database: full-text search for exact words, and pgvector for meaning. Each section of a design is one row.
3. **Make the embeddings with a model hosted in Australia,** in the bank's own cloud account, so no design leaves it.
4. **Check permission inside the query,** with row-level security, so a search can't return a row the person may not see.
5. **Limit who can reach the database,** and log every read by a person. Delete the search copy when a design's text is deleted.
6. **Leave the original files sealed by the app,** as they are today.

The trade-off is that a database administrator could read the search copy.

## 6. Models

Today every agent uses Claude, set in one place. The engine reaches it through a library that works with other providers too, so a new model doesn't mean new agents.

- **Default:** the model named in each agent's file.
- **An organisation's own choice:** picked from a list, which can include a model in its own cloud.
- **A new model:** it can join the list, but nobody can switch to it until every agent has an accuracy score on it. A new model is a major change ([3.1](#31-versions)).
- **Claude on Amazon Bedrock in Australia:** not built. It takes an AWS account, a new connection in the engine beside the Anthropic one, and only model names that start with `au.`, which keep the work in Sydney and Melbourne. The accuracy tests run again before anyone switches ([009](decisions/009-ai-models.md)).
- **Skills:** the coding agent's own model does the work, so the draft names the model it ran on.

## 7. Deployment

The last two options run the same containers. Only the settings change.

| Option | What runs | Records | Sign-in |
| --- | --- | --- | --- |
| Skills | Agents and checks only | Files | None |
| Container | Three containers on one machine: web, app and db ([013](decisions/013-hosting.md)) | Its own database | Passkey, or single sign-on |
| Self-hosted | The same, on the organisation's own container service | The cloud's managed database | Single sign-on |

Today Docker starts the whole app with one command.

### 7.1 Self-hosted

The organisation picks its own cloud, and arch-desk doesn't recommend one. There's no reference setup in the repo, and none is planned for now. These are the services that would fit on three clouds:

| Cloud | App | Database | Files |
| --- | --- | --- | --- |
| Azure | Container Apps | Azure Database for PostgreSQL | Blob Storage |
| Amazon Web Services (AWS) | Elastic Container Service (ECS) on Fargate | RDS for PostgreSQL | S3 |
| Google Cloud | Cloud Run | Cloud SQL for PostgreSQL | Cloud Storage |

- **Anywhere else:** Kubernetes or another container service works too.
- **What stays on:** the database and the engine, because reviews run in the background and the engine keeps watching the queue. The website and the server behind it can switch off when nobody's using them, where the cloud allows it.
- **The engine:** it has its own container today, and runs up to 10 reviews side by side. Two engines can share the queue, because each review is held by one engine at a time. Only the engine has the AI model's key. The server starts a review only while an engine with a key is running.
- **Functions:** AWS Lambda and the like don't suit it, because they don't stay on.

## 8. Requirements

What arch-desk has to do is in Context and the team pages. This pagele says how well it has to do it. The figures are starting points, until there are real results.

| ID | Quality | Target |
| --- | --- | --- |
| NFR-01 | Speed | A draft is ready within 30 minutes of a complete design |
| NFR-02 | Size | 10 reviews can run at once |
| NFR-03 | Location | Designs, records and AI models stay in the country the organisation picks |
| NFR-04 | Retention | Signed records are kept for seven years, or longer if the organisation says so |
| NFR-05 | Tracing | One ID follows a design from intake to signature |
| NFR-06 | Access | The web app meets Web Content Accessibility Guidelines (WCAG) 2.2, level AA |

NFR means non-functional requirement. Security has its own page, and Testing has the pass marks for the agents.

For Reef, the group's minimums in reef-architecture, Requirements 3, win wherever they ask for more.
