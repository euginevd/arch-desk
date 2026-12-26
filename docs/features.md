# Features

An admin switches features on and off in Platform, Features. It's the only place they're switched in the app ([015](decisions/015-features.md)).

They're laid out by the phase of delivery they belong to, and each phase has a switch over all its features. A phase with no features yet doesn't show.

A feature that's off leaves the menus and its pages, and the server refuses it. What it saved is kept.

| Feature | Id | Phase | A new install |
| --- | --- | --- | --- |
| **[Early architecture check](ideas.md).** Tells someone with an idea what to reuse, which rules apply and who approves it. | `early-check` | Initiate | On |
| **Design review.** Architecture Team reviews designs against enterprise standards. | `architecture-team` | Design | On |
| **Threat models.** The security reviewer lists what could go wrong with a design. | `threat-models` | Design | On |
| **Private check.** Requesters see what the reviewers may raise before they submit. | `private-check` | Design | On |
| **Copy the template's prompt.** Puts the template on the clipboard, for an AI tool your company approves. | `copy-prompt` | Design | On |
| **Import a completed review.** Brings in a review that a coding agent finished outside arch-desk. | `saved-reviews` | Design | On |
| **Go-live review.** Assurance Team checks what was built is ready to go live. | `assurance-team` | Transition | Off |
| **Portfolio plan.** Portfolio Team plans the enterprise and its future state. | `portfolio-team` | Operate | Off |
| **Ask the desk.** The assistant that answers questions about designs and standards. | `ask-the-desk` | Every phase | On |
| **Email notifications.** Emails people when a design needs them, or something is said or decided about it ([Email](email.md)). | `emails` | Every phase | On |
| **Use my Claude subscription for everything.** Reviews, writing help, Ask the desk, portfolio plans and evaluations all run on it ([Testing 8](testing.md#8-using-your-own-claude-plan)). | `tests-on-plan` | AI and testing, in a demo | Off |

Every phase starts on. Turning one off turns off everything in it, and each feature goes back to its own setting when the phase is on again. Every phase, and AI and testing, aren't phases, so they have no switch of their own. One of the design review, the go-live review and the portfolio plan always stays on.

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

A feature has a switch only if an organisation could have a real reason to turn it off: it runs AI and costs money, it sends something out, it trusts work done outside arch-desk, it's a whole team, or it opens arch-desk to people outside the projects. The rest are always on, such as comments on a design, the templates, search inside designs, the auditor's pack, model evaluations and model choice.

A signed record depends on these, so they can't be turned off either: signing in, the multi-factor check on it, roles, nobody changing their own, the audit log, the checks on what's sent in, and a person signing every decision.
