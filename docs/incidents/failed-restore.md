# A failed restore

A backup won't go back, and you need it to. Nothing here changes the backup, so take your time.

## 1. Stop, and keep what you have

- Copy the whole backups folder somewhere else before you try anything.
- Don't delete the old database or its volumes, even if they look broken.

## 2. Read what it said

| It says | It means | Do this |
| --- | --- | --- |
| There's no backup called… | The name's wrong, or it's looking in another folder | Run `docker compose exec db backup list`. Check `BACKUP_DIR` |
| It was made with another BACKUP_KEY, or someone changed it | The key in `.env` isn't the one that locked it | Try the key in your password manager. If it's right, treat it as [a break-in](leak-or-break-in.md) |
| It's damaged | The file changed after it was made, such as a bad disk or a copy that stopped early | Copy it again from where it came from, or use the one before |
| This database isn't empty | There's something here already | Follow [On this computer](../backups.md#4-restore-one), which empties it first |
| The restore doesn't match the backup | Some of it didn't arrive | Check there's free disk. Empty it and try again |
| Password authentication failed | The database was made with another password | Empty the database as in [On this computer](../backups.md#4-restore-one), and try again |

If it restores but **the server won't start**:

- **"A newer version of arch-desk has changed this database":** use the version that made the backup, or a later one. `backup list` shows it. [Releases](../releases.md#2-go-back) says how.
- **It names DATA_KEY:** put back the one the backup was made with.

## 3. Try the one before

Test each one, newest first, until one passes. This doesn't touch the real database:

```sh
docker compose exec db backup list
docker compose exec db backup test NAME
```

Restore the first that passes. Everything after it is lost, so write down the time it was made.

## 4. If none of them open

- Look for a copy: another disk, a synced folder or another computer that ran arch-desk.
- If the old database still starts, make a new backup of it: `docker compose exec db backup now`
- Evidence packs people downloaded still count. Each one has its fingerprint, so a signed decision can be shown even when its record is gone.

## 5. Afterwards

1. Tell the architects what was lost, and which decisions need signing again.
2. Find out why nobody knew. The daily test should have caught it, so check `docker compose logs db` and who looks at the last backup on the Admin portal's Home.
3. Do the [three-monthly restore](../backups.md#5-every-three-months) this week.
