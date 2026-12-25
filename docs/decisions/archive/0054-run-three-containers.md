# 0054. Run three containers: web, app and db

**Status:** Superseded by [0090](../0090-hosting.md), 25 December 2026. Accepted 23 December 2026.

## Decision

arch-desk runs in three containers, where it had six.

| Container | What's in it |
| --- | --- |
| web | The All portals page, the three portals at `/app/`, and the server behind them |
| app | The engine that runs the reviews |
| db | The database, with its daily backup beside it |

- **Old links still work.** The All portals page passes on whatever comes after the `#`, and port 5172 sends people to 5173.
- **The All portals page can still be hosted by itself.** It's its own folder of plain files, and `apps/home/Dockerfile` builds it alone.
- **In a cloud there are two:** web and app. The cloud's own managed database takes the place of db, and backs itself up. Each of the two can have more than one copy.

## Rationale

- Fewer things to start, watch, update and pay for.
- The app stays apart because it reads documents nobody has checked, and holds the AI model's key.

## Implications

### What keeps it safe

- **The app can't reach a backup.** It signs in to the database as an ordinary user. Before this it was the superuser, which could have run a program in the database's container and read the backups there. Now only that container's own scripts can be the superuser.
- **The server's health and metrics are on another port**, which isn't opened to people.
- **If memory runs short,** the backup stops before the database does.

If web stops, the All portals page goes with it. If db stops, so do the backups, though there's nothing new to back up then.
