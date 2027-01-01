# Decisions

Each choice and why, so nobody undoes one by accident. There's one record for each, numbered from 001, and they run from why we built it to how it's run. A new choice gets the next number.

A decision says what we want, and the build follows it. If the build has to differ, update the decision. What's built so far is in the [README](../../README.md#status-and-limitations).

- **Small edit:** change the record in place. Git history keeps the old wording.
- **Design change:** write a new decision that supersedes the old one, and delete the old one in the same pull request. Git keeps it, and its number isn't used again.

Every record uses the headings in [template.md](template.md). Leave out Alternatives if there were none. A record's name is its topic in a word or two. The headings are the same in every repo, and [reef-architecture](https://github.com/euginevd/reef-architecture/blob/main/decisions/README.md#records-in-other-repos) explains them.

A record's status is Proposed or Accepted. Merging a record accepts it, so there's no separate approval. Use Proposed only for one that's merged before the choice is settled. Smaller choices are marked *proposed* on the page they belong to.

| Record | Decision |
| --- | --- |
| [001](001-build-or-buy.md) | Build or buy: build, because no product does the whole job today |
| [002](002-product.md) | Product: an open source project each organisation runs for itself |
| [003](003-portals.md) | Portals: one app, with a portal for each kind of person |
| [004](004-identity.md) | Identity: who gets in, how they prove it, and what they can do |
| [005](005-solution-designs.md) | Solution designs: one template and one Markdown source for every design |
| [006](006-standards.md) | Standards: each organisation connects its own, from GitHub or files |
| [007](007-agents.md) | Agents: each does one job, is reused wherever it comes up, and a person signs |
| [008](008-ai-reviewers.md) | AI reviewers: four check a design apart, and code holds the limits |
| [009](009-ai-models.md) | AI models: Claude Sonnet for every agent, in Sydney and Melbourne |
| [010](010-sign-off.md) | Sign-off: only a reviewer decides, and every decision is in one register |
| [011](011-input-checks.md) | Input checks: plain code checks everything before the AI reads it |
| [012](012-stored-designs.md) | Stored designs: encrypted, and searched in memory with no index |
| [013](013-hosting.md) | Hosting: three containers, on any cloud |
| [014](014-web-app.md) | Web app: the company's own tool, for a desktop first |
| [015](015-features.md) | Features: every switch on one page |
| [016](016-software-factory.md) | Software Factory: agents build, code checks and a person approves |
