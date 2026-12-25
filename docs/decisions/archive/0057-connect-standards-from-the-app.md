# 0057. Connect standards from the app

**Status:** Superseded by [0085](../0085-standards.md), 25 December 2026. Accepted 24 December 2026.

## Decision

An administrator brings in the company's standards from inside arch-desk, in one of two ways:

- **GitHub.** arch-desk opens GitHub with an app already filled in, using GitHub's [app manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest). The person creates it and picks the repo. It belongs to their account and can only read files. This is the only way to connect a repo, public or private. There's no sample to start with: one more source, read a different way, was confusing.
- **File upload.** Files, folders and zips. Each upload is the whole set.

Each organisation has its own app, and its key is kept in the database, sealed with `ENDPOINT_KEY`. Removing the connection keeps the app, and so does resetting a demo, so nobody makes a second one to connect again. The `GITHUB_APP_` settings are gone.

## Rationale

The old way meant making an app by hand, downloading its key and pasting it into `.env`. That's slow, it needs someone with access to the server, and the key passes through too many hands. Not every company keeps its standards in Git, either.

## Implications

### What it costs

- GitHub Enterprise Server isn't supported.
- An install that used the `GITHUB_APP_` settings, the sample or any other public repo has to connect again. The version in use stays in use.
- Uploads have no history to link to, and nothing to sync.
