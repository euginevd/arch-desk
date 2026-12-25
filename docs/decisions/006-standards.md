# 006. Standards

**Status:** Accepted, 25 December 2026

## Context

Reviews check designs against an organisation's own standards. Some keep them in Git and others in documents.

## Risks

A design is judged against the wrong rules, or rules that changed halfway through its review.

## Decision

arch-desk ships with no organisation's rules. An admin connects their own from inside the app, in one of two ways:

- **GitHub:** arch-desk opens GitHub with an app already filled in, and the person creates it and picks the repo. The app can only read files. It's the only way to connect a repo, public or private.
- **File upload:** files, folders and zips. Each upload is the whole set.

The rest is the same for both:

- **Publishing:** a new version is checked and published before reviews use it. Who publishes one is in [004](004-identity.md#3-roles).
- **Rule files:** each rule is one short Markdown file, marked must or should, with why it's there, an example that passes and one that fails.
- **Skills:** one command connects them to a GitHub repo or a folder.
- **Two repos:** arch-desk is the tool, and reef-architecture holds Reef's rules, to try it with.

## Rationale

- Any organisation can connect its own rules, and nothing in the tool changes.
- Nobody's review changes halfway through.
- People and agents read a rule the same way.
- Making the GitHub app by hand is slow, needs access to the server and passes its key through too many hands.

## Alternatives

- **Git only:** not every company keeps its standards in Git.
- **A built-in sample:** one more source, read a different way, would confuse people.

## Implications

- Reviews can't start until a set of rules is published.
- The GitHub app belongs to the person's own account. Its key is kept sealed in the database, and removing the connection keeps the app.
- GitHub Enterprise Server isn't supported.
- Uploads have no history to link to, and nothing to sync.

## Review

Look at this again when an organisation needs Confluence, SharePoint or GitHub Enterprise Server.

The rule format and the steps are in [Architecture 5.1 and 5.2](../architecture.md#51-rule-files).
