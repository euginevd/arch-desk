# 007. Agents

**Status:** Accepted, 26 December 2026

Replaces 007, Teams. Git keeps it.

## Context

The app helps with work in every phase, from a request to a system that's switched off. The agents were in three teams, each with a lead. A job that comes up in more than one place didn't fit, and some agents had two to five jobs.

## Risks

- Work falls between two agents, or one gives in to another.
- More agents to test and keep up to date.

## Decision

Each agent does one job, and is reused wherever that job comes up. No agent belongs to a team.

- **One folder:** every agent's files are in `agents/`, with its own instructions, limits and versions. One list in the code says what each one does, in which phase, who it helps and which feature runs it.
- **One job:** an agent gets only what its job needs, and no tool it doesn't use. Code sets that, not the prompt.
- **Code joins them:** agents don't talk to each other. A review, a go-live check or a plan is a fixed set of steps in code that calls the agents it needs.
- **A person signs:** each step ends with whoever holds that role. No agent signs, approves or sends anything.
- **Switches:** people switch features on and off, not agents. An agent runs only while its feature is on.

## Rationale

- Changing one job can't change how another one behaves, and each can be scored alone.
- A new phase can use the agents that are there.
- People see who an agent helps, not how the agents are organised.

## Alternatives

- **Keep the teams.** Fewer folders move, but a team only makes sense for three of the seven phases.
- **One agent that does everything.** Less to look after, but its long instructions get in each other's way, and nobody can score one job alone.

## Implications

- An agent with a second job is split, and the new one starts without a score. AI testing is the exception: it's a light first test, so two agents share it. One runs the tests and the other does the rest, and the rest of its jobs each run alone with only what they need.
- Agents keep their names, because signed records and scores use them.
- The five that review designs still say "Architecture Team" in their own instructions. Changing scored words means scoring them again.

## Review

Look at this again if two agents often give different answers to the same question, or if looking after them takes more time than it saves.

The agents are described in [AI reviewers](../ai-reviewers.md), [Analysts](../analysts.md), [Planners](../planners.md) and [Requests](../requests.md).
