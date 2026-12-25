# Features

An admin switches features on and off in Platform, Features. It's the only place they're switched in the app ([0078](decisions/0078-switch-every-feature-in-one-place.md)).

A feature that's off leaves the menus and its pages, and the server refuses it. What it saved is kept.

| Feature | Id | Part of | A new install |
| --- | --- | --- | --- |
| **Architecture Team.** Reviews designs against enterprise standards. | `architecture-team` | Architecture | On |
| **Threat models.** The security reviewer lists what could go wrong with a design. | `threat-models` | Architecture | On |
| **Private check.** Requesters see what the reviewers may raise before they submit. | `private-check` | Architecture | On |
| **Comments on a design.** People comment on the exact words. Messages stay either way. | `comments` | Architecture | On |
| **Design templates.** Blank designs to download as Word or Markdown. | `templates` | Architecture | On |
| **Copy the template's prompt.** Puts the template on the clipboard, for an AI tool your company approves. | `copy-prompt` | Architecture | On |
| **Import a completed review.** Brings in a review that a coding agent finished outside arch-desk. | `saved-reviews` | Architecture | On |
| **Auditor's pack.** One download with the evidence for every decision in a period. | `auditor-pack` | Architecture | On |
| **Assurance Team.** Checks what was built is ready to go live. | `assurance-team` | Assurance | Off |
| **Portfolio Team.** Plans the enterprise and its future state. | `portfolio-team` | Portfolio | Off |
| **Ask the desk.** The assistant that answers questions about designs and standards. | `ask-the-desk` | Across the app | On |
| **Email notifications.** Emails people when a design needs them, or something is said or decided about it ([Email](email.md)). | `emails` | Across the app | On |
| **Search inside designs.** Search looks at a design's words, not only its name. | `design-search` | Across the app | On |
| **Model evaluations.** Admins test an AI model from the app before they switch to it. | `model-evaluations` | AI operations | On |
| **Model choice.** The page that compares AI models, and says which suits each agent. | `model-choice` | AI operations | On |
| **Use my Claude subscription for test runs.** Evaluations count towards your plan's limits and use no API credit. Design reviews never use it. | `tests-on-plan` | Testing, in a demo | Off |

Copying the template's prompt needs the templates, and the subscription switch needs evaluations. While the one it needs is off, so is the other. One team always stays on.

## From the settings file

These go in `.env`, and take effect when arch-desk starts.

| Setting | What it does |
| --- | --- |
| `FEATURES_ON` | Features fixed on, by id, split by commas |
| `FEATURES_OFF` | Features fixed off, the same way |
| `FEATURES_PAGE` | `false` takes the Features page away, so features only change here |

A fixed feature shows on the page as locked. Take it out of the file, and the choice made in the app comes back. arch-desk won't start with a name that isn't a feature.

## Add one

Add it to the list in `apps/api/src/features.ts` with its routes, and hide what it puts on a page with `me.features`. The tests cover it both ways: `apps/web/src/features.test.tsx` won't compile until it says where the feature shows.

## What has no switch

Signing in, the multi-factor check on it, roles, nobody changing their own, the audit log, the checks on what's sent in, and a person signing every decision.
