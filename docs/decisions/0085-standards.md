# 0085. Standards

**Status:** Accepted, 25 December 2026

Replaces [0031](archive/0031-publish-rules-before-reviews-use-them.md), [0037](archive/0037-take-rules-from-a-git-repo.md), [0038](archive/0038-ship-with-no-organisations-rules.md), [0039](archive/0039-connect-the-skills-with-one-command.md), [0040](archive/0040-keep-the-tool-and-the-rules-in-two-repos.md), [0041](archive/0041-keep-each-rule-in-one-short-file.md) and [0057](archive/0057-connect-standards-from-the-app.md).

## Context

Reviews check designs against an organisation's own standards. Some keep them in Git and others in documents. Connecting GitHub used to mean making an app by hand and pasting its key into `.env`.

## Risks

A design is judged against the wrong rules, or rules that changed halfway through its review.

## Decision

arch-desk ships with no organisation's rules. An administrator connects their own from inside the app, in one of two ways:

- **GitHub:** arch-desk opens GitHub with an app already filled in, and the person creates it and picks the repo. The app can only read files. It's the only way to connect a repo, public or private.
- **File upload:** files, folders and zips. Each upload is the whole set.

The rest is the same for both:

- **Publishing:** a new version is checked and published before reviews use it.
- **Rule files:** each rule is one short Markdown file, marked must or should, with why it's there, an example that passes and one that fails.
- **Skills:** one command connects them to a GitHub repo or a folder.
- **Two repos:** arch-desk is the tool, and reef-architecture holds Reef's rules, to try it with.

## Rationale

- Any organisation can connect its own rules, and nothing in the tool changes.
- Nobody's review changes halfway through.
- People and agents read a rule the same way.
- Making the GitHub app by hand was slow, needed access to the server and passed its key through too many hands.

## Alternatives

- **Git only:** not every company keeps its standards in Git.
- **A built-in sample:** one more source, read a different way, was confusing.

## Implications

- Reviews can't start until a set of rules is published.
- The GitHub app belongs to the person's own account. Its key is kept sealed in the database, and removing the connection keeps the app.
- GitHub Enterprise Server isn't supported.
- Uploads have no history to link to, and nothing to sync.

## Review

Look at this again when an organisation needs Confluence, SharePoint or GitHub Enterprise Server.

The rule format and the steps are in [Architecture 5.1 and 5.2](../architecture.md#51-rule-files).
