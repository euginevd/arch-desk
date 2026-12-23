# Backups

arch-desk backs itself up every day, and restores each backup to check it. This page says how to keep one safe, and how to put one back.

## 1. What happens by itself

- **Every day** at 2 am in Sydney (3 am in summer), it backs up the database and the uploaded files together. If the computer is off then, it does it when it's next on.
- **Before an upgrade** changes the database, it makes one more. If that fails, the upgrade stops and nothing changes.
- **Each daily backup is tested.** It's restored into a scratch database, and every table's rows and every file are checked. If a backup or its test fails, it tries again every 10 minutes. The Admin portal's Home says so once 26 hours pass without a good one.
- **After 30 days** a backup is deleted. The newest one is always kept.

The database and the files always match, because both are taken from one moment. Each backup is encrypted, and has checksums that show if it was damaged or changed.

A design you delete stays in the backups until those are deleted too.

## 2. Where they go

They start in a Docker volume on the same computer. That's no help if the computer is lost, so **put them on another disk or a synced folder.** Set the folder in `.env`, as a full path, then run `docker compose up --detach --wait`:

```sh
BACKUP_DIR=/mnt/backups/arch-desk
```

On Linux, let the container write to it first: `sudo chown 1000:1000 /mnt/backups/arch-desk`.

**Keep your keys apart from the backups.** This prints them. Put them in a password manager:

```sh
docker compose run --rm setup keys
```

`BACKUP_KEY` opens the backups, and `DATA_KEY` opens the designs and records inside them. Nobody can get them back for you.

## 3. Commands

| To | Run |
| --- | --- |
| Back up now | `docker compose exec db backup now` |
| List the backups | `docker compose exec db backup list` |
| Test the newest | `docker compose exec db backup test` |
| Test another | `docker compose exec db backup test NAME` |
| See how the last ones went | `docker compose logs db` |

`BACKUP_KEEP_DAYS` and `BACKUP_AT` in `.env` change how long they're kept and when they're made.

## 4. Restore one

A restore only goes into an empty install. It never writes over anything.

**On another computer, or after losing this one:**

1. Get arch-desk and make `.env`, as in [Start](start.md). Don't start it yet.
2. Put `BACKUP_KEY`, `DATA_KEY` and `ENDPOINT_KEY` in `.env`, from your password manager. Set `BACKUP_DIR` to the folder with your backups.
3. Restore the newest, or name one:

```sh
docker compose run --rm restore
docker compose run --rm restore NAME
```

4. It ends with "Restored". Start arch-desk: `docker compose up --detach --wait`

**On this computer, to go back to an earlier day:** everything since that backup is lost, signed records included. Make a backup first, so it isn't gone for good. Then empty the database and the files, and restore. The keys and the backups stay.

```sh
docker compose exec db backup now before-restore
docker compose down
docker volume rm arch-desk_database arch-desk_design-files
docker compose run --rm restore NAME
docker compose up --detach --wait
```

**From an older install, with a `postgres` container:** the database has a new home, so it moves by backup. Make one with the old version, stop it, and start this version with the same keys and backups. Restore the backup, then start arch-desk. The old database stays in its own volume, `postgres-data`.

If it stops with an error, see [A failed restore](incidents/failed-restore.md).

## 5. Every three months

The daily test shows that a backup opens. It doesn't show that you could do it without this computer. So every three months, restore the newest one on another computer, with the keys from your password manager. Sign in, open a signed decision, and note the date.
