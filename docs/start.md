# Start arch-desk

From nothing to signed in, on one computer. The demo takes one command once you have the repo. It costs nothing to run, and it starts empty: seven people, and no designs.

## 1. What you need

- **Docker**, running. A current Docker Desktop on Windows or a Mac, or Docker Engine 26 or later on Linux. It's been tested with Docker 29 and Compose 5.8.
- **Git**, and about 4 GB of free disk.
- **Access to the images.** They're private for now, so someone has to let your GitHub account read them. Make a [classic access token](https://github.com/settings/tokens/new?scopes=read:packages&description=arch-desk%20images) with only `read:packages`, then sign in to the registry with it as the password:

```sh
docker login ghcr.io --username YOUR-GITHUB-NAME
```

If the images aren't out yet, or you want to change the code, [build them yourself](#5-build-it-yourself) instead.

## 2. Start the demo

```sh
git clone https://github.com/euginevd/arch-desk.git
cd arch-desk
cp .env.example .env
docker compose up --detach --wait
```

The last line is the one that starts it. It downloads the images, makes the keys it needs, sets up the database and waits until everything is healthy. Then open the All portals page on <http://localhost:5173> and pick a portal, or go straight to one. No one needs a password:

| Portal | Open | Then press |
| --- | --- | --- |
| Requester, to raise a request, back one, write its business case or send designs in | <http://localhost:5173/requester> | **Continue as Maeve**, **Ruth**, **Bridget** or **Sam** |
| Reviewer, to decide and sign | <http://localhost:5173/reviewer> | **Continue as Alex**, or **Grace** to look after the rules and records too |
| Admin, to run arch-desk | <http://localhost:5173/admin> | **Continue as Jordan** |

To change to someone else, open the menu under your name at the top right, choose **All portals**, then open another portal and sign in there.

**Set it up first.** Nothing is reviewed until there are rules to review against, so the Requester and Reviewer portals stay closed until they're published. Sign in as Jordan, or press **Continue as Jordan to set it up** in either portal, and follow the three steps: your company's name and logo, your standards, then turn them on. With no standards of your own yet, download [reef-architecture](https://github.com/euginevd/reef-architecture) as a zip and use **File upload**.

Everything after that comes from people using it. Sam uploads a design, the reviewers read it, Alex decides, and Grace sees the record.

**Start again** when you want a clean slate: as Jordan, open Platform, Features, and choose **Reset the demo**. Everything in it goes, the audit log and the rules connection included, and setup starts again. Only your GitHub app stays, so you connect the repo again without setting it up. Only a demo has this button.

There's nothing else to fill in. The keys are made on your computer the first time, and kept in a Docker volume that only these containers read.

## 3. Start a real one

1. In `.env`, change `DEMO=true` to `DEMO=`. Do this before the first start. The demo and a real organisation can't share a database.
2. Start it: `docker compose up --detach --wait`
3. Make yourself the first admin. This prints a link to add your passkey. It works once, for 24 hours.

```sh
docker compose exec web node src/enrol.ts --email you@example.com --name "Your Name" --company "Your Company"
```

4. Save your keys somewhere safe, such as a password manager. **Without them, nobody can open a backup.**

```sh
docker compose run --rm setup keys
```

5. In the Admin portal, follow the three setup steps. Then add your people in Platform, People and roles. You're only the admin, so give someone the lead reviewer role, to sign designs and publish the rules after that.

To run reviews, put `ANTHROPIC_API_KEY` in `.env` and run step 2 again. Reviews cost money. Until there's a key, the app works and says why it can't start one.

## 4. Day to day

Run these from the arch-desk folder.

| To | Run |
| --- | --- |
| See if it's healthy | `docker compose ps` |
| Read the logs | `docker compose logs web app` |
| Use a changed `.env` | `docker compose up --detach --wait` |
| Stop it, and keep everything | `docker compose down` |
| Upgrade it, or go back | [Releases](releases.md) |
| Back it up, or restore it | [Backups](backups.md) |

**`docker compose down --volumes` deletes everything:** the designs, the signed records, the keys, and the backups too unless you [moved them](backups.md#2-where-they-go).

If port 5173 or 5172 is taken, change `WEB_PORT` or `HOME_PORT` in `.env`. Port 5172 is only the All portals page's old address, and it sends people to 5173.

## 5. Build it yourself

You need Node 22.18 or later as well.

```sh
cp .env.example .env
npm start
```

It's the same app, built from the source in front of you, and its logs stay in the terminal until you press Ctrl+C, which stops it. `npm start -- --detach` gives the terminal back and leaves it running. The other commands in these guides use the published images. For one you built, put the file's name in each: `docker compose --env-file .env -f deploy/container/compose.yml` and then the rest.

## 6. What's running

| Container | What it does | Can reach |
| --- | --- | --- |
| web | The All portals page, the three portals and the server behind them, on port 5173 | The database, and GitHub |
| app | The review engine | The database, the AI model, GitHub and approved test endpoints |
| db | The database, and a backup every day, tested | Nothing |

Another, `setup`, makes any missing keys at each start, then stops. `npm start` removes it once it has finished. With the published images it stays in the list as exited, and `docker compose rm --force setup` removes it.

Every one runs as an ordinary user, can't change its own files, has none of root's powers and has a memory limit. Only web opens a port, and only to this computer. The app can't read a backup, or the key that opens one.

## 7. Connect your standards

An admin does this in the app: in step 2 of setup, or later under **Platform**, **Connections**. Each standard is a Markdown file in [the format arch-desk reads](architecture.md#51-rule-files). Word and PDF policies aren't read.

**From GitHub.** It works the same for a private repo and a public one. Nothing goes in `.env`.

1. Sign in to GitHub in the same browser, as someone who can make apps for the account that owns the repo.
2. In arch-desk, choose **GitHub**, type your GitHub organisation and press **Connect GitHub**. For a repo in your own account, choose **Connect without an organisation** instead.
3. GitHub opens with an app filled in. Press **Create GitHub App**. It belongs to that account, and it can only read files.
4. GitHub then asks where to install it. Pick **Only select repositories**, choose the one repo and press **Install**.
5. You come back to arch-desk, which connects that repo's main branch and loads it. If you gave it more than one repo, it asks which one. **Sync now** reads it again after that.

**Remove connection** stops arch-desk reading the repo. The version in use stays in use, and connecting again uses the same app. To use another branch or repo, remove the connection, then connect again and pick it.

You do steps 3 and 4 once. GitHub sends the app's key straight to your server, which seals it with `ENDPOINT_KEY`, so you never see it or copy it. For each read, the server asks GitHub for a token that lasts an hour at most, covers that one repo and can only read its files. Each organisation has one app, for one GitHub account. Connecting a repo in another account makes a new app in place of the old one. GitHub Enterprise Server isn't supported.

To cut arch-desk off, uninstall the app on GitHub.

**From your computer.** Choose **File upload**, then drop in files, folders and zips in any mix, up to 10 MB. Folders named `principles`, `standards`, `patterns` and `systems` are read as they would be in a repo. Any other file goes by the `type` at its top. Each upload is the whole set and takes the place of the one before, so upload every file again when one changes.

Either way, what you load is a new version, and reviews use it once it's published.

**Don't load private standards into a demo that other people can open.** A demo has no passwords, so anyone who reaches it can read them.
