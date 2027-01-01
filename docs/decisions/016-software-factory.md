# 016. Software Factory

**Status:** Accepted, 1 January 2027

## Context

A signed design still has to be built by hand, and nothing shows that what was built is what was signed. AI agents can write a small app in minutes, but nobody should have to trust them to check their own work.

## Risks

An agent writes something unsafe, or follows an instruction planted in what it reads, and it's released without anyone noticing.

## Decision

Agents build from the signed design, inside arch-desk, and code decides what gets through.

- **A feature, off at first:** it uses the roles and portals that are there.
- **Four agents, one job each:** planner, builder, verifier and gatekeeper. The one that writes the code never writes its tests.
- **Code runs the steps:** no agent has a tool, a key, a way to merge or a say in what happens next.
- **Every gate has to pass:** a scan that can't finish counts as a failure.
- **A person for what matters:** a security reviewer reads any change to who can do what, and approves the exact commit that's released. Nobody approves their own build.
- **One stop switch:** it stops every build and holds every release.

## Rationale

- A limit held in code still holds when an agent is wrong or has been misled.
- The evidence is collected as it builds, so the reviewer reads one pack and the sponsor sees a test for each must-have.

## Alternatives

- **A separate app:** it would need its own sign-in, roles and audit log, and the link to the signed design would be weaker.
- **Agents that run their own tools:** quicker to start, but the limits would rest on a prompt.

## Implications

- It builds one kind of app, on a built-in template, and deploys nothing yet.
- The app image carries Git, two scanners and their list of known problems, so it's about 3.4 GB. It still has no shell. There's no fourth container.
- **Risk that's left:** the scans and the gatekeeper can miss something, and the tests run in a limited process and not on a separate machine.

## Review

Look at this again before it deploys anywhere, or builds on a repository outside arch-desk.

How it works is in [Software Factory](../software-factory.md).
