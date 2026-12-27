# A bad agent version

A version of an agent has been missing things, making things up or doing something it shouldn't. Stop it, find every record it worked on, and get those looked at again.

## 1. Stop it now

Pick the first one that fits, then check the Agents page.

- **It has an earlier version you trust.** Hold it there: put `AGENT_VERSIONS=security-architect@1.1.0` in `.env`, with your agent and version, and run `docker compose up --detach --wait`. The Agents page lists the earlier ones.
- **It's one of the go-live agents.** Switch AI testing off in Platform, Features.
- **It's an AI reviewer with no earlier version.** A design needs all five, so stop the engine: `docker compose stop app`. New reviews wait in the queue. People can still read everything.

## 2. List what it worked on

```sh
docker compose exec web node src/agent-records.ts security-architect@1.1.0
```

It lists every signed record: design decisions, go-live decisions, and reviews made in a coding agent. It says who signed each one, and how many drafts aren't signed yet. Add `--csv` for a spreadsheet, with emails.

In the web app, pick the version under **Any agent version** on Decisions, then **Export**. That covers design decisions.

## 3. Have them looked at again

1. Send each reviewer their own list, and say what the agent got wrong.
2. The reviewer reads each one with that in mind. Signed records never change. If a decision was wrong, the project team sends the design again, and the new decision replaces the old one.
3. Do the drafts the same way. Don't sign one until its design has been reviewed again.
4. Start with systems that are live, and with decisions that found nothing.

## 4. Fix it

1. Make a test design that shows the problem, so the scores catch it next time.
2. Fix the agent, release it as a new version, and score it. [AGENTS.md](../../AGENTS.md) has the commands.
3. Upgrade, take it out of `AGENT_VERSIONS`, and start the engine if you stopped it: `docker compose up --detach --wait`
4. If people use it in a coding agent, tell them to update the plugin. This page doesn't stop a version they already have.

Write down what happened, when it started, the list from step 2 and who checked each one.
