# 013. Hosting

**Status:** Accepted, 25 December 2026

## Context

Every container is one more thing to start, watch and pay for. Organisations already have a cloud, and it isn't always the same one.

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
- app stays apart because it reads documents nobody has checked, and is the only one that calls the AI model.
- The organisation already has a cloud, so it's their choice.

## Implications

- If web stops, the All portals page and all three portals stop with it.
- If db stops, so do the backups, though there's nothing new to back up then.
- If memory runs short, the backup stops before the database does.
- Each organisation writes the setup for its own cloud.

## Review

Look at this again if one part of web needs to grow or restart without the rest.

The services that fit on each cloud are in [Architecture 7.1](../architecture.md#71-self-hosted).
