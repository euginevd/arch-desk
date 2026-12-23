# Releases

How to upgrade arch-desk, how to go back, and how to publish a version.

Each release has one number for the whole app, such as 0.1.0. The menu under your name shows it.

## 1. Upgrade

```sh
git pull
docker compose up --detach --wait
```

If the new version changes the database, it's [backed up](backups.md) first. The version before stays on the computer, ready to use.

If you set `ARCH_DESK_VERSION` in `.env`, change it to the new number, or empty it.

## 2. Go back

Put the version you had in `.env`, and start it again:

```sh
ARCH_DESK_VERSION=0.1.0
```

```sh
docker compose up --detach --wait
```

What happens next depends on what the newer version did to the database:

| It | Then |
| --- | --- |
| Didn't change the database | The older version starts. Nothing is lost |
| Only added things the older version never looks at | The older version starts. Nothing is lost |
| Changed something the older version needs | **The older version refuses to start, and says so.** You choose below |

If it refuses, there are two ways forward:

- **Go forward again.** Empty `ARCH_DESK_VERSION` and start it. Nothing is lost. If you can wait for a fix, do this.
- **Restore the backup from before the upgrade.** Everything since then is lost, signed records included. The backup is called `before-` and the newer version's number, such as `before-0.2.0`. Follow [On this computer](backups.md#4-restore-one). It makes a backup of today first, so you can still open what was signed since. Tell the architects whose decisions they were. They'll need to sign them again.

There's no third way. A database that's been changed can't be changed back without losing something, so arch-desk doesn't pretend to.

## 3. Put one agent back

An agent can go back without the app. Hold it at an earlier version in `.env`, with commas between several, then run `docker compose up --detach --wait`:

```sh
AGENT_VERSIONS=desk-assistant@1.0.0
```

The Agents page shows the version in use. Any agent you don't name runs at its current one. A name or a version that isn't there stops the server, so a typo can't leave the wrong one running. For a version that turned out to be bad, see [A bad agent version](incidents/bad-agent-version.md).

## 4. Publish a version

For whoever looks after the repo.

1. **Give it a number.** Change `version` in `package.json`, run `npm install --package-lock-only`, and change the number in `deploy/container/compose.published.yml`. A test fails if they differ.
2. **Mark each database change.** Look at every new file in `apps/api/migrations`. If the version before can still run on the database it leaves, add this on a line of its own. It's only true when the change adds something the old code never reads or needs filled in. If you aren't sure, leave it out.

```sql
-- goes-back: yes
```

3. **Merge it**, then push a tag with the same number:

```sh
git tag v0.1.0
git push origin v0.1.0
```

The [publish](../.github/workflows/publish.yml) workflow runs the checks, then builds, scans, pushes and signs each image. It stops if an image has a serious security hole that has a fix, or if that version is out already. The packages are private until someone changes that in GitHub.

Support covers the newest two versions.

### Check an image is ours

Each image is signed by that workflow, and carries a list of what's in it and how it was built. With `cosign` installed:

```sh
cosign verify ghcr.io/euginevd/arch-desk-api:0.1.0 \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity-regexp '^https://github.com/euginevd/arch-desk/\.github/workflows/publish\.yml@refs/'
docker buildx imagetools inspect ghcr.io/euginevd/arch-desk-api:0.1.0 --format '{{ json .SBOM }}'
```
