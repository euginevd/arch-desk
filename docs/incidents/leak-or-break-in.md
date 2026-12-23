# A leak or a break-in

Someone may have seen or changed something they shouldn't have. Close access, keep the evidence, then work out who needs to know.

## 1. Close access

- **All of it:** `docker compose stop web`. Nobody can sign in, and nothing is deleted.
- **One person:** remove them in Settings. That ends their access straight away.
- **A review that's running now:** `docker compose stop worker` as well.

## 2. Keep the evidence

Do this before you fix anything. Don't delete anything, and don't run `docker compose down`: it throws the logs away.

```sh
docker compose run --rm backup now evidence
docker compose logs --timestamps > arch-desk-logs.txt
```

Copy both somewhere safe, with the time you found out and how. Old backups are deleted after 30 days, so move the ones you need. The audit log can only be added to, so it still shows who did what: it's on Audit in the Admin portal, and in the backup.

## 3. Change the keys

Change the ones that may be out. If you can't tell, change them all. This makes a new one:

```sh
docker compose run --rm --entrypoint openssl setup rand -hex 32
```

| Key | Where | What changing it does |
| --- | --- | --- |
| AI model | The provider's website, then `ANTHROPIC_API_KEY` in `.env` | Stops anyone else spending your money |
| GitHub App | GitHub, then `GITHUB_APP_PRIVATE_KEY` | Stops anyone else reading your repositories |
| `SESSION_KEY` | `.env` | Signs everyone out |
| `ENDPOINT_KEY` | `.env` | Each test endpoint has to be added again, with a new token |
| `DATA_KEY` | `.env`, with the old one in `DATA_KEY_OLD` | Protects what's saved from now on. What was saved before still opens with the old one |
| `BACKUP_KEY` | `.env` | Protects new backups. Keep the old key for the old ones |
| Database password | See below | Nothing outside Docker can reach the database, so this one is last |

For the database password, run this and type the new one twice. Then put it in `.env` as `POSTGRES_PASSWORD`:

```sh
docker compose exec postgres psql -U desk -c '\password'
```

`docker compose up --detach --wait` uses the new keys. It also opens the web app again, so do it once the way in is closed.

## 4. Work out who's affected

- What did they reach: designs, decisions, people's names and emails, a repository, a test endpoint?
- From when to when? The audit log and the saved logs show it.
- Did they change anything? A signed decision's evidence pack has a fingerprint. If a copy's fingerprint doesn't match, someone changed that copy.

## 5. Tell people

Tell everyone affected: what happened, what was seen, what you've done and what they should do. Tell your organisation's own security and privacy teams first, because they may have to tell a regulator too. In Australia, [the privacy regulator's guide](https://www.oaic.gov.au/privacy/notifiable-data-breaches/quick-reference-guide-for-responding-to-data-breaches) says when that is and how long you have.

If the hole is in arch-desk itself, report it privately: [SECURITY.md](../../SECURITY.md).
