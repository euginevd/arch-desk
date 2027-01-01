# Features

An admin switches features on and off in Platform, Features. It's the only place they're switched in the app ([015](decisions/015-features.md)).

They're laid out by the phase of delivery they belong to, and each phase has a switch over all its features. A phase with no features yet doesn't show.

Initiate, Business case, Mobilise, Design and Build and test list roles first. Turning a role off takes away everything it does, and its person on a demo's sign-in page. Two roles that can't work without each other share a switch. Analyst needs Requester and Sponsor, so it's off while they are.

A feature that's off leaves the menus and its pages, and the server refuses it. What it saved is kept.

| Feature | Id | Phase | A new install |
| --- | --- | --- | --- |
| **[Requester and Sponsor](requests.md).** One raises a request and the other backs it. | `requests` | Initiate | On |
| **[Business analyst](requests.md#business-case).** Writes the business case and its requirements. While it's off, the sponsor does. | `analyst` | Business case | On |
| **[Project manager](lifecycle.md).** Records the team, the signed plan and the money being released. While it's off, design starts once the money is approved. | `project-manager` | Mobilise | On |
| **Solution architect and Reviewer.** One sends designs in and the other decides, with the AI reviewers. | `architecture-team` | Design | On |
| **Threats.** The security reviewer lists what could go wrong with a design. | `threat-models` | Design | On |
| **Precheck.** Solution architects see what the reviewers may raise before they submit. | `private-check` | Design | On |
| **Prompt.** Puts the template on the clipboard, for an AI tool your company approves. | `copy-prompt` | Design | On |
| **Import.** Brings in a review that a coding agent finished outside arch-desk. | `saved-reviews` | Design | On |
| **[Delivery lead](lifecycle.md#build-and-test).** Builds the signed design, shows each condition is met and puts it live. | `delivery-lead` | Build and test | On |
| **[Software Factory](software-factory.md).** AI agents build a small web app from its signed design. A security reviewer approves the release. | `software-factory` | Build and test | Off |
| **[AI testing](analysts.md).** A light first test of an AI system before go-live. Your own security testing still decides. | `assurance-team` | Transition | Off |
| **[Systems](lifecycle.md#systems).** Lists what's live, when each system ends, what it's for and what's coming. | `systems` | Operate | On |
| **Portfolio.** Plans the enterprise and its future state. | `portfolio-team` | Operate | Off |
| **Assistant.** Ask the desk, which answers questions about designs and standards. | `ask-the-desk` | Every phase | On |
| **Email.** Emails people when a design needs them, or something is said or decided about it ([Email](email.md)). | `emails` | Every phase | On |
| **Subscription.** Everything runs on your own Claude subscription: reviews, writing help, Ask the desk, portfolio plans and evaluations ([Testing 8](testing.md#8-using-your-own-claude-plan)). | `tests-on-plan` | AI and testing, in a demo | Off |

Every phase starts on. Turning one off turns off everything in it, and each feature goes back to its own setting when the phase is on again. Every phase, and AI and testing, aren't phases, so they have no switch of their own. One of Requester and Sponsor, Solution architect and Reviewer, AI testing and Portfolio always stays on.

**To try one phase alone,** leave it on and turn the other phases off. With only Initiate on, a requester raises a request, and their sponsor backs it and writes its case, with no designs or reviews. Turn Business case on too, and an analyst writes it. A solution architect's Home becomes the same box, and Designs leaves their menu. In a demo, the sign-in page leaves out anyone who'd have nothing to do. Turn the phases back on and everything is as it was.

## From the settings file

These go in `.env`, and take effect when arch-desk starts.

| Setting | What it does |
| --- | --- |
| `FEATURES_ON` | Features fixed on, by id, split by commas |
| `FEATURES_OFF` | Features fixed off, the same way |
| `FEATURES_PAGE` | `false` takes the Features page away, so features only change here |

A fixed feature shows on the page as locked. Take it out of the file, and the choice made in the app comes back. A feature fixed on stays on when its phase is off. arch-desk won't start with a name that isn't a feature, so take out any that lost its switch: `comments`, `templates`, `design-search`, `auditor-pack`, `model-evaluations` and `model-choice`.

## Add one

Add it to the list in `apps/api/src/features.ts` with its phase and its routes, and hide what it puts on a page with `me.features`. The tests cover it both ways: `apps/web/src/features.test.tsx` won't compile until it says where the feature shows.

## What has no switch

A feature has a switch only if an organisation could have a real reason to turn it off: it runs AI and costs money, it sends something out, it trusts work done outside arch-desk, it's a whole phase's work, or it's a role with its own part of the portal. The rest are always on, such as comments on a design, the templates, search inside designs, the auditor's pack, model evaluations and model choice.

A signed record depends on these, so they can't be turned off either: signing in, the multi-factor check on it, roles, nobody changing their own, the audit log, the checks on what's sent in, and a person signing every decision.
