# Decisions

Each choice and why, so nobody undoes one by accident. There's one record for each, numbered from 001, and they run from why we built it to how it's run. A new choice gets the next number.

A decision says what we want, and the build follows it. If the build has to differ, update the decision. What's built so far is in the [README](../../README.md#status-and-limitations).

- **Small edit:** change the record in place. Git history keeps the old wording.
- **Design change:** write a new decision that supersedes the old one. Mark the old one Superseded and move it to the [archive](#archive) in the same pull request.

Every record uses the headings in [template.md](template.md). Leave out Alternatives if there were none. A record's name is its topic in a word or two. The headings are the same in every repo, and [reef-architecture](https://github.com/euginevd/reef-architecture/blob/main/decisions/README.md#records-in-other-repos) explains them.

A record's status is Proposed, Accepted, Superseded or Withdrawn, for one that's dropped with nothing in its place. Merging a record accepts it, so there's no separate approval. Use Proposed only for one that's merged before the choice is settled. Smaller choices are marked *proposed* on the page they belong to.

| Record | Decision |
| --- | --- |
| [001](001-build-or-buy.md) | Build or buy: build, because no product does the whole job today |
| [002](002-product.md) | Product: an open source project each organisation runs for itself |
| [003](003-portals.md) | Portals: one app, with a portal for each kind of person |
| [004](004-identity.md) | Identity: who gets in, how they prove it, and what they can do |
| [005](005-solution-designs.md) | Solution designs: one template and one Markdown source for every design |
| [006](006-standards.md) | Standards: each organisation connects its own, from GitHub or files |
| [007](007-teams.md) | Teams: three teams of five agents, and each can run alone |
| [008](008-ai-reviewers.md) | AI reviewers: four check a design apart, and code holds the limits |
| [009](009-ai-models.md) | AI models: Claude Sonnet for every agent, in Sydney and Melbourne |
| [010](010-sign-off.md) | Sign-off: only a reviewer decides, and every decision is in one register |
| [011](011-input-checks.md) | Input checks: plain code checks everything before the AI reads it |
| [012](012-stored-designs.md) | Stored designs: encrypted, and searched in memory with no index |
| [013](013-hosting.md) | Hosting: three containers, on any cloud |
| [014](014-web-app.md) | Web app: the company's own tool, for a desktop first |
| [015](015-features.md) | Features: every switch on one page |

## Archive

These aren't in force any more. Each one keeps its number and says what replaced it, or why it was dropped. They have four digits, so 0004 here isn't 004 above.

| Record | Decision | Replaced by |
| --- | --- | --- |
| [0001](archive/0001-start-a-fresh-plan-that-reuses-todays-code.md) | Start a fresh plan that reuses today's code | Nothing: the plan is done, and arch-desk is built |
| [0002](archive/0002-run-as-an-open-source-project.md) | Run as an open source project | [002](002-product.md) |
| [0003](archive/0003-switch-teams-on-by-organisation.md) | Switch teams on by organisation | [0075](archive/0075-let-each-team-run-alone.md) |
| [0004](archive/0004-offer-three-deployment-options.md) | Offer three deployment options | [002](002-product.md) |
| [0005](archive/0005-give-every-team-the-same-shape.md) | Give every team the same shape | [007](007-teams.md) |
| [0006](archive/0006-keep-the-four-ai-reviewers-apart.md) | Keep the four AI reviewers apart | [008](008-ai-reviewers.md) |
| [0007](archive/0007-require-four-things-in-every-design.md) | Require four things in every design | [005](005-solution-designs.md) |
| [0008](archive/0008-use-three-finding-levels.md) | Use three finding levels | [010](010-sign-off.md) |
| [0009](archive/0009-limit-what-an-ai-reviewer-can-do.md) | Limit what an AI reviewer can do | [008](008-ai-reviewers.md) |
| [0010](archive/0010-enforce-tools-and-limits-in-code.md) | Enforce tools and limits in code | [008](008-ai-reviewers.md) |
| [0011](archive/0011-label-evidence-as-quoted-or-worked-out.md) | Label evidence as quoted or worked out | [008](008-ai-reviewers.md) |
| [0012](archive/0012-pass-work-through-one-review-record.md) | Pass work through one review record | [008](008-ai-reviewers.md) |
| [0013](archive/0013-stop-a-review-when-an-agent-fails-twice.md) | Stop a review when an agent fails twice | [008](008-ai-reviewers.md) |
| [0014](archive/0014-tell-one-made-up-example.md) | Tell one made-up example | Nothing: the example is in the docs, and nothing else depends on this |
| [0015](archive/0015-give-portfolio-team-five-planners.md) | Give Portfolio Team five planners | [007](007-teams.md) |
| [0016](archive/0016-take-the-list-of-systems-from-git.md) | Take the list of systems from Git | [007](007-teams.md) |
| [0017](archive/0017-let-the-chief-reviewer-draft-the-record.md) | Let the Chief reviewer draft the record | [008](008-ai-reviewers.md) |
| [0018](archive/0018-keep-agents-in-versioned-markdown-files.md) | Keep agents in versioned markdown files | [008](008-ai-reviewers.md) |
| [0019](archive/0019-install-the-skills-as-one-plugin.md) | Install the skills as one plugin | [002](002-product.md) |
| [0020](archive/0020-sign-only-in-the-web-app.md) | Sign only in the web app | [010](010-sign-off.md) |
| [0021](archive/0021-one-role-signs-all-three.md) | One role signs all three | [010](010-sign-off.md) |
| [0022](archive/0022-keep-a-superseded-record.md) | Keep a superseded record | [010](010-sign-off.md) |
| [0023](archive/0023-run-self-hosted-on-any-cloud.md) | Run self-hosted on any cloud | [013](013-hosting.md) |
| [0024](archive/0024-give-the-engine-its-own-container.md) | Give the engine its own container | [013](013-hosting.md) |
| [0025](archive/0025-build-one-web-app.md) | Build one web app | [003](003-portals.md) |
| [0026](archive/0026-copy-the-travel-claims-design.md) | Copy the travel-claims design | [014](014-web-app.md) |
| [0027](archive/0027-use-the-doorway-logo.md) | Use the Doorway logo | [014](014-web-app.md) |
| [0028](archive/0028-build-from-the-mock-up.md) | Build from the mock-up | Nothing: the web app is built |
| [0029](archive/0029-keep-the-menu-to-one-word-names.md) | Keep the menu to one-word names | [003](003-portals.md) |
| [0030](archive/0030-give-settings-six-sections.md) | Give Settings six sections | [0071](archive/0071-split-admin-into-three-sections.md) |
| [0031](archive/0031-publish-rules-before-reviews-use-them.md) | Publish rules before reviews use them | [006](006-standards.md) |
| [0032](archive/0032-use-arch-desk-as-the-only-brand.md) | Use arch-desk as the only brand | [0056](archive/0056-put-the-companys-brand-first.md) |
| [0033](archive/0033-let-design-cards-move-by-themselves.md) | Let design cards move by themselves | [010](010-sign-off.md) |
| [0034](archive/0034-accept-a-finding-until-an-end-date.md) | Accept a finding until an end date | [010](010-sign-off.md) |
| [0035](archive/0035-copy-the-travel-claims-assistant.md) | Copy the travel-claims assistant | [014](014-web-app.md) |
| [0036](archive/0036-switch-only-to-a-scored-model.md) | Switch only to a scored model | [009](009-ai-models.md) |
| [0037](archive/0037-take-rules-from-a-git-repo.md) | Take rules from a Git repo | [006](006-standards.md) |
| [0038](archive/0038-ship-with-no-organisations-rules.md) | Ship with no organisation's rules | [006](006-standards.md) |
| [0039](archive/0039-connect-the-skills-with-one-command.md) | Connect the skills with one command | [006](006-standards.md) |
| [0040](archive/0040-keep-the-tool-and-the-rules-in-two-repos.md) | Keep the tool and the rules in two repos | [006](006-standards.md) |
| [0041](archive/0041-keep-each-rule-in-one-short-file.md) | Keep each rule in one short file | [006](006-standards.md) |
| [0042](archive/0042-write-a-solution-architecture.md) | Write a solution architecture | Nothing: the docs are written this way now |
| [0043](archive/0043-start-the-public-repo-from-one-clean-commit.md) | Start the public repo from one clean commit | Nothing: the repo is public |
| [0044](archive/0044-set-starting-targets-and-pass-marks.md) | Set starting targets and pass marks | [009](009-ai-models.md) |
| [0045](archive/0045-build-no-cloud-desk.md) | Build no cloud desk | Nothing: it said only what we weren't building |
| [0046](archive/0046-give-each-kind-of-person-a-portal.md) | Give each kind of person a portal | [003](003-portals.md) |
| [0047](archive/0047-give-templates-versions.md) | Give templates versions | [005](005-solution-designs.md) |
| [0048](archive/0048-build-comments-into-the-app.md) | Build comments into the app | [005](005-solution-designs.md) |
| [0049](archive/0049-check-everything-before-the-ai-reads-it.md) | Check everything before the AI reads it | [011](011-input-checks.md) |
| [0050](archive/0050-let-an-administrator-set-which-markings-go-to-the-ai.md) | Let the operator set which markings go to the AI | [011](011-input-checks.md) |
| [0051](archive/0051-search-designs-in-memory.md) | Search designs in memory | [012](012-stored-designs.md) |
| [0052](archive/0052-keep-one-source-for-each-design.md) | Keep one source for each design | [005](005-solution-designs.md) |
| [0053](archive/0053-redraw-pictures-as-text.md) | Redraw pictures as text | [005](005-solution-designs.md) |
| [0054](archive/0054-run-three-containers.md) | Run three containers: web, app and db | [013](013-hosting.md) |
| [0055](archive/0055-let-a-model-help-write-before-it-reviews.md) | Let a model help write before it reviews | [009](009-ai-models.md) |
| [0056](archive/0056-put-the-companys-brand-first.md) | Put the company's brand first | [014](014-web-app.md) |
| [0057](archive/0057-connect-standards-from-the-app.md) | Connect standards from the app | [006](006-standards.md) |
| [0058](archive/0058-design-for-desktop-first.md) | Design for desktop first | [014](014-web-app.md) |
| [0059](archive/0059-build-it-up-from-real-use.md) | Build it up from real use | [002](002-product.md) |
| [0060](archive/0060-write-down-what-isnt-built.md) | Write down what isn't built | [002](002-product.md) |
| [0061](archive/0061-rewrite-every-upload-into-one-template.md) | Rewrite every upload into one template | [005](005-solution-designs.md) |
| [0062](archive/0062-ask-one-question-at-a-time.md) | Ask one question at a time | [005](005-solution-designs.md) |
| [0063](archive/0063-download-now-and-publish-later.md) | Download now and publish later | [005](005-solution-designs.md) |
| [0064](archive/0064-encrypt-designs-when-stored.md) | Encrypt designs when stored | [012](012-stored-designs.md) |
| [0065](archive/0065-let-a-reviewer-reject-a-design.md) | Let a reviewer reject a design | [010](010-sign-off.md) |
| [0066](archive/0066-close-a-condition-with-evidence.md) | Close a condition with evidence | [010](010-sign-off.md) |
| [0067](archive/0067-keep-one-decision-register.md) | Keep one decision register | [010](010-sign-off.md) |
| [0068](archive/0068-call-only-people-architects.md) | Call only people architects | [008](008-ai-reviewers.md) |
| [0069](archive/0069-show-nothing-as-finished-early.md) | Show nothing as finished early | [014](014-web-app.md) |
| [0070](archive/0070-use-five-roles.md) | Use five roles | [004](004-identity.md) |
| [0071](archive/0071-split-admin-into-three-sections.md) | Split Admin into three sections | [003](003-portals.md) |
| [0072](archive/0072-run-claude-in-australia-for-a-bank.md) | Run Claude in Australia for a bank | [009](009-ai-models.md) |
| [0073](archive/0073-make-every-page-read-as-the-real-thing.md) | Make every page read as the real thing | [014](014-web-app.md) |
| [0074](archive/0074-start-a-new-install-empty.md) | Start a new install empty | [014](014-web-app.md) |
| [0075](archive/0075-let-each-team-run-alone.md) | Let each team run alone | [007](007-teams.md) |
| [0076](archive/0076-pick-the-cheapest-model-that-passes.md) | Pick the cheapest model that passes | [009](009-ai-models.md) |
| [0077](archive/0077-run-tests-on-the-owners-plan.md) | Let the owner run tests on their own Claude plan | [009](009-ai-models.md) |
| [0079](archive/0079-claude-plan.md) | Let a demo use the owner's Claude plan | [009](009-ai-models.md) |
