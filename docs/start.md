# Start arch-desk

From nothing to signed in, on one computer. The demo takes one command once you have the repo. It costs nothing to run, and it starts empty: three people, and no designs.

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

The last line is the one that starts it. It downloads the images, makes the keys it needs, sets up the database and waits until everything is healthy. Then open the project page on <http://localhost:5173> and pick a portal, or go straight to one. No one needs a password:

| Portal | Open | Then press |
| --- | --- | --- |
| Requester, to send designs in | <http://localhost:5173/app/#/requester> | **Continue as Sam** |
| Architect, to decide and sign | <http://localhost:5173/app/#/home> | **Continue as Alex** |
| Admin, to run arch-desk | <http://localhost:5173/app/#/overview> | **Continue as Jordan** |

To change to someone else, open the menu under your name at the top right, choose **All portals**, then open another portal and sign in there.

**Set it up first.** Nothing is reviewed until there are rules to review against, so the Requester and Architect portals stay closed until they're published. Sign in as Jordan, or press **Continue as Jordan to set it up** in either portal, and follow the three steps: your company's name and logo, your standards, then turn them on. With no standards of your own yet, choose **Start with a sample**.

Everything after that comes from people using it. Sam uploads a design, the reviewers read it, Alex decides, and Jordan sees the record.

**Start again** when you want a clean slate: as Jordan, open Platform, Demo, and choose **Reset the demo**. Everything in it goes, the audit log and the rules connection included, and setup starts again. Only a demo has this page.

There's nothing else to fill in. The keys are made on your computer the first time, and kept in a Docker volume that only these containers read.

## 3. Start a real one

1. In `.env`, change `DEMO=true` to `DEMO=`. Do this before the first start. The demo and a real organisation can't share a database.
2. Start it: `docker compose up --detach --wait`
3. Make yourself the first administrator. This prints a link to add your passkey. It works once, for 24 hours.

```sh
docker compose exec web node src/enrol.ts --email you@example.com --name "Your Name" --company "Your Company"
```

4. Save your keys somewhere safe, such as a password manager. **Without them, nobody can open a backup.**

```sh
docker compose run --rm setup keys
```

5. In the Admin portal, follow the three setup steps. Then add your people in Platform, People and roles.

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

If port 5173 or 5172 is taken, change `WEB_PORT` or `HOME_PORT` in `.env`. Port 5172 is only the project page's old address, and it sends people to 5173.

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
| web | The project page, the three portals and the server behind them, on port 5173 | The database, and GitHub |
| app | The review engine | The database, the AI model, GitHub and approved test endpoints |
| db | The database, and a backup every day, tested | Nothing |

Another, `setup`, makes any missing keys at each start, then stops. `npm start` removes it once it has finished. With the published images it stays in the list as exited, and `docker compose rm --force setup` removes it.

Every one runs as an ordinary user, can't change its own files, has none of root's powers and has a memory limit. Only web opens a port, and only to this computer. The app can't read a backup, or the key that opens one.

## 7. Connect a private repo

A public repo needs nothing more. A private one is read through a GitHub App that you make and own. No one's password or personal token is used. For each read, the server asks GitHub for a token that lasts an hour at most, covers that one repo and can only read its files.

1. On GitHub, make the app. For a company, open the organisation's **Settings**, then **Developer settings**, **GitHub Apps**, **New GitHub App**. For your own account, start from your own **Settings**.
   - **Name:** anything that's free, such as `your-company-arch-desk`. **Homepage URL:** any address of yours.
   - **Webhook:** turn **Active** off. arch-desk doesn't use one.
   - **Repository permissions:** set **Contents** to **Read-only**. GitHub adds Metadata by itself. Leave the rest at no access.
   - **Where can this app be installed:** only on this account.
2. On the app's page, note the **App ID**, then choose **Generate a private key**. A `.pem` file downloads. Treat it like a password.
3. Fill in `.env`. The slug is the end of the app's address, `github.com/apps/your-company-arch-desk`. The key goes on one line, with `\n` where each line ended:

```sh
GITHUB_APP_ID=123456
GITHUB_APP_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----\nMII...\n-----END RSA PRIVATE KEY-----
GITHUB_APP_SLUG=your-company-arch-desk
```

4. Restart it, so it reads the changed `.env`: `docker compose up --detach --wait`
5. As an administrator, go to where you connect your standards and choose **install the GitHub App**. On GitHub, pick **Only select repositories** and the one repo.
6. Come back, type the repo's name and choose **Connect**. Its access then says "Read only, through the GitHub App".

Delete the `.pem` once `.env` has it, or keep it in a password manager. To cut arch-desk off, uninstall the app on GitHub.

**Don't connect a private repo to a demo that other people can open.** A demo has no passwords, so anyone who reaches it can read the standards.
