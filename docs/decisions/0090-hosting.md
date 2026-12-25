# 0090. Hosting

**Status:** Accepted, 25 December 2026

Replaces [0023](archive/0023-run-self-hosted-on-any-cloud.md), [0024](archive/0024-give-the-engine-its-own-container.md) and [0054](archive/0054-run-three-containers.md).

## Context

arch-desk ran in six containers, which was a lot to start, watch and pay for. Organisations already have a cloud, and it isn't always the same one.

## Risks

A document nobody has checked reaches the database's backups or the wrong keys, or the whole app stops because one part did.

## Decision

arch-desk runs in three containers:

| Container | What's in it |
| --- | --- |
| web | The All portals page, the three portals, and the server behind them |
| app | The engine that runs the reviews |
| db | The database, with its daily backup beside it |

- **In a cloud:** self-hosted runs on any cloud, with two containers, web and app. The cloud's own managed database takes the place of db and backs itself up. Each of the two can have more than one copy.
- **Database access:** app signs in as an ordinary user, so it can't reach a backup.
- **Health and metrics:** on another port, which isn't opened to people.

## Rationale

- There are fewer things to start, watch, update and pay for.
- app stays apart because it reads documents nobody has checked, and holds the AI model's key.
- The organisation already has a cloud, so it's their choice.

## Implications

- If web stops, the All portals page and all three portals stop with it.
- If db stops, so do the backups, though there's nothing new to back up then.
- If memory runs short, the backup stops before the database does.
- The repo has no reference setup for a cloud, so each organisation writes its own.

## Review

Look at this again if one part of web needs to grow or restart without the rest.

The services that fit on each cloud are in [Architecture 7.1](../architecture.md#71-self-hosted).
